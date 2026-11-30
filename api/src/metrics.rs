//! Metriche in memoria per la sezione statistiche dell'admin: richieste al minuto (ultima ora),
//! latenze, errori, e campioni di CPU/RAM del sistema e del processo (ultimi 3 minuti).

use std::{
    collections::VecDeque,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};

use axum::{extract::Request, extract::State, middleware::Next, response::Response};
use chrono::Utc;
use serde::Serialize;
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, Pid, ProcessRefreshKind, ProcessesToUpdate, RefreshKind, System};

use crate::state::AppState;

/// Minuti di traffico conservati.
const MINUTES: usize = 60;
/// Latenze conservate per il calcolo del 95° percentile.
const LATENCIES: usize = 2000;
/// Campioni di sistema conservati (uno ogni `SAMPLE_EVERY`).
const SAMPLES: usize = 90;
const SAMPLE_EVERY: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, Copy, Serialize, Default)]
pub struct Minute {
    /// Inizio del minuto (secondi Unix)
    pub t: i64,
    pub richieste: u64,
    pub errori: u64,
    /// Latenza media in millisecondi
    pub latenza_ms: f64,
    #[serde(skip)]
    latency_total_us: u64,
}

#[derive(Debug, Clone, Copy, Serialize, Default)]
pub struct Sample {
    pub t: i64,
    /// Uso della CPU di tutto il sistema (%)
    pub cpu: f32,
    /// Uso della CPU di questo processo (% di un core)
    pub cpu_processo: f32,
    pub ram_usata: u64,
    pub ram_totale: u64,
    /// Memoria residente di questo processo (byte)
    pub ram_processo: u64,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct HostInfo {
    pub sistema: String,
    pub host: String,
    pub cpu_modello: String,
    pub cpu_core: usize,
    pub avvio_sistema_secs: u64,
    pub disco_totale: u64,
    pub disco_libero: u64,
}

pub struct Metrics {
    started: Instant,
    total: AtomicU64,
    errors: AtomicU64,
    minutes: Mutex<VecDeque<Minute>>,
    latencies: Mutex<VecDeque<u32>>,
    samples: Mutex<VecDeque<Sample>>,
    host: Mutex<HostInfo>,
}

impl Default for Metrics {
    fn default() -> Self {
        Self {
            started: Instant::now(),
            total: AtomicU64::new(0),
            errors: AtomicU64::new(0),
            minutes: Mutex::new(VecDeque::with_capacity(MINUTES + 1)),
            latencies: Mutex::new(VecDeque::with_capacity(LATENCIES + 1)),
            samples: Mutex::new(VecDeque::with_capacity(SAMPLES + 1)),
            host: Mutex::new(HostInfo::default()),
        }
    }
}

/// Riepilogo del traffico per la pagina live.
#[derive(Debug, Serialize)]
pub struct TrafficSummary {
    pub richieste_totali: u64,
    pub errori_totali: u64,
    pub latenza_media_ms: f64,
    pub latenza_p95_ms: f64,
    pub avviato_da_secs: u64,
    pub minuti: Vec<Minute>,
}

impl Metrics {
    fn record(&self, latency: Duration, error: bool) {
        self.total.fetch_add(1, Ordering::Relaxed);
        if error {
            self.errors.fetch_add(1, Ordering::Relaxed);
        }
        let now_min = Utc::now().timestamp() / 60 * 60;
        let us = latency.as_micros().min(u64::MAX as u128) as u64;
        if let Ok(mut minutes) = self.minutes.lock() {
            if minutes.back().map(|m| m.t) != Some(now_min) {
                minutes.push_back(Minute { t: now_min, ..Default::default() });
                while minutes.len() > MINUTES {
                    minutes.pop_front();
                }
            }
            if let Some(m) = minutes.back_mut() {
                m.richieste += 1;
                m.errori += u64::from(error);
                m.latency_total_us += us;
                m.latenza_ms = m.latency_total_us as f64 / m.richieste as f64 / 1000.0;
            }
        }
        if let Ok(mut lat) = self.latencies.lock() {
            lat.push_back((us / 100).min(u32::MAX as u64) as u32); // decimi di millisecondo
            while lat.len() > LATENCIES {
                lat.pop_front();
            }
        }
    }

    pub fn traffic(&self) -> TrafficSummary {
        let mut sorted: Vec<u32> = self.latencies.lock().map(|l| l.iter().copied().collect()).unwrap_or_default();
        sorted.sort_unstable();
        let avg = if sorted.is_empty() { 0.0 } else { sorted.iter().map(|v| *v as f64).sum::<f64>() / sorted.len() as f64 / 10.0 };
        let p95 = sorted.get((sorted.len() as f64 * 0.95) as usize).or(sorted.last()).map_or(0.0, |v| *v as f64 / 10.0);
        // Minuti senza richieste inclusi (a zero), così il grafico ha una scala del tempo regolare
        let now_min = Utc::now().timestamp() / 60 * 60;
        let stored: Vec<Minute> = self.minutes.lock().map(|m| m.iter().copied().collect()).unwrap_or_default();
        let minuti = (0..MINUTES as i64)
            .rev()
            .map(|i| {
                let t = now_min - i * 60;
                stored.iter().find(|m| m.t == t).copied().unwrap_or(Minute { t, ..Default::default() })
            })
            .collect();
        TrafficSummary {
            richieste_totali: self.total.load(Ordering::Relaxed),
            errori_totali: self.errors.load(Ordering::Relaxed),
            latenza_media_ms: (avg * 10.0).round() / 10.0,
            latenza_p95_ms: p95,
            avviato_da_secs: self.started.elapsed().as_secs(),
            minuti,
        }
    }

    pub fn samples(&self) -> Vec<Sample> {
        self.samples.lock().map(|s| s.iter().copied().collect()).unwrap_or_default()
    }

    pub fn host(&self) -> HostInfo {
        self.host.lock().map(|h| h.clone()).unwrap_or_default()
    }
}

/// Middleware: misura ogni richiesta (le statistiche stesse escluse, per non falsare i numeri).
pub async fn track(State(state): State<AppState>, request: Request, next: Next) -> Response {
    let skip = request.uri().path().starts_with("/api/admin/stats");
    let started = Instant::now();
    let response = next.run(request).await;
    if !skip {
        state.metrics.record(started.elapsed(), response.status().is_server_error());
    }
    response
}

/// Campiona CPU e memoria ogni 2 secondi (sysinfo calcola la CPU come differenza tra due letture).
pub fn spawn_sampler(metrics: Arc<Metrics>) {
    tokio::task::spawn_blocking(move || {
        let mut sys = System::new_with_specifics(
            RefreshKind::nothing().with_cpu(CpuRefreshKind::nothing().with_cpu_usage()).with_memory(MemoryRefreshKind::nothing().with_ram()),
        );
        let pid = Pid::from_u32(std::process::id());
        let cpus = sys.cpus().len().max(1);
        let disks = sysinfo::Disks::new_with_refreshed_list();
        // Disco che contiene la cartella di lavoro (o il più grande)
        let cwd = std::env::current_dir().unwrap_or_default();
        let disk = disks
            .iter()
            .filter(|d| cwd.starts_with(d.mount_point()))
            .max_by_key(|d| d.mount_point().as_os_str().len())
            .or_else(|| disks.iter().max_by_key(|d| d.total_space()));
        if let Ok(mut host) = metrics.host.lock() {
            *host = HostInfo {
                sistema: format!("{} {}", System::name().unwrap_or_default(), System::os_version().unwrap_or_default()).trim().to_string(),
                host: System::host_name().unwrap_or_default(),
                cpu_modello: sys.cpus().first().map(|c| c.brand().trim().to_string()).unwrap_or_default(),
                cpu_core: cpus,
                avvio_sistema_secs: System::uptime(),
                disco_totale: disk.map_or(0, |d| d.total_space()),
                disco_libero: disk.map_or(0, |d| d.available_space()),
            };
        }
        loop {
            std::thread::sleep(SAMPLE_EVERY);
            sys.refresh_cpu_usage();
            sys.refresh_memory_specifics(MemoryRefreshKind::nothing().with_ram());
            sys.refresh_processes_specifics(ProcessesToUpdate::Some(&[pid]), true, ProcessRefreshKind::nothing().with_cpu().with_memory());
            let process = sys.process(pid);
            let sample = Sample {
                t: Utc::now().timestamp(),
                cpu: sys.global_cpu_usage(),
                cpu_processo: process.map_or(0.0, |p| p.cpu_usage()),
                ram_usata: sys.used_memory(),
                ram_totale: sys.total_memory(),
                ram_processo: process.map_or(0, |p| p.memory()),
            };
            if let Ok(mut samples) = metrics.samples.lock() {
                samples.push_back(sample);
                while samples.len() > SAMPLES {
                    samples.pop_front();
                }
            }
            if let Ok(mut host) = metrics.host.lock() {
                host.avvio_sistema_secs = System::uptime();
            }
        }
    });
}
