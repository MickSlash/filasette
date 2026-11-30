//! `filasette paypal-setup`: crea una volta sola, nella sandbox, il prodotto del catalogo PayPal e i
//! due piani (mensile 1.70 EUR, annuale 15.00 EUR) e ne salva gli id in `lc_premium_catalog`.
//! Rilanciato non cambia niente: controlla che gli id salvati esistano ancora su PayPal (se un piano
//! è stato disattivato lo riattiva, se non esiste più, es. con un'altra app sandbox, lo ricrea).

use anyhow::{bail, Result};

use super::{
    model::{Plan, CURRENCY},
    paypal::PayPal,
    store::{self, PRODUCT_KEY},
};
use crate::state::AppState;

const PRODUCT_NAME: &str = "Filasette Premium";
const PRODUCT_DESCRIPTION: &str = "Abbonamento Premium della demo Filasette (solo sandbox)";

pub async fn run(state: AppState) -> Result<()> {
    let Some(billing) = state.billing.as_deref() else {
        bail!(
            "PayPal non configurato: servono PAYPAL_MODE=sandbox, PAYPAL_CLIENT_ID e PAYPAL_CLIENT_SECRET di un'app Sandbox \
             (vedi i log qui sopra)"
        );
    };
    let paypal = &billing.paypal;
    let saved = store::catalog(&state.pg).await?;
    let mut changed = false;

    let product_id = match saved.get(PRODUCT_KEY) {
        Some(id) => match paypal.get_product(id).await {
            Ok(()) => {
                println!("Prodotto \"{PRODUCT_NAME}\": già presente ({id})");
                id.clone()
            }
            Err(err) if err.is_not_found() => {
                println!("Il prodotto salvato non esiste su PayPal: ne creo uno nuovo");
                changed = true;
                create_product(&state, paypal).await?
            }
            Err(err) => return Err(err.into()),
        },
        None => {
            changed = true;
            create_product(&state, paypal).await?
        }
    };

    for plan in Plan::ALL {
        let label = format!("{} ({} {CURRENCY} ogni {})", plan.name(), plan.price(), if plan.months() == 1 { "mese" } else { "anno" });
        match saved.get(plan.key()) {
            Some(id) => match paypal.get_plan(id).await {
                Ok(info) if info.status == "ACTIVE" => println!("Piano {label}: già presente ({id})"),
                Ok(info) => {
                    paypal.activate_plan(id).await?;
                    changed = true;
                    println!("Piano {label}: era {}, riattivato ({id})", info.status);
                }
                Err(err) if err.is_not_found() => {
                    println!("Il piano {} salvato non esiste su PayPal: ne creo uno nuovo", plan.key());
                    changed = true;
                    create_plan(&state, paypal, &product_id, plan, &label).await?;
                }
                Err(err) => return Err(err.into()),
            },
            None => {
                changed = true;
                create_plan(&state, paypal, &product_id, plan, &label).await?;
            }
        }
    }

    if changed {
        println!("Fatto: il Premium è disponibile (GET /api/premium/piani/ → disponibile: true).");
    } else {
        println!("Niente da fare: prodotto e piani erano già pronti.");
    }
    for (var, value) in [("PAYPAL_PLAN_MONTHLY_ID", &billing.plan_monthly_id), ("PAYPAL_PLAN_YEARLY_ID", &billing.plan_yearly_id)] {
        if value.is_some() {
            println!("Nota: {var} è impostato, il server usa quello al posto del piano salvato.");
        }
    }
    Ok(())
}

async fn create_product(state: &AppState, paypal: &PayPal) -> Result<String> {
    let id = paypal.create_product(PRODUCT_NAME, PRODUCT_DESCRIPTION).await?;
    store::save_catalog(&state.pg, PRODUCT_KEY, &id).await?;
    println!("Prodotto \"{PRODUCT_NAME}\": creato ({id})");
    Ok(id)
}

async fn create_plan(state: &AppState, paypal: &PayPal, product_id: &str, plan: Plan, label: &str) -> Result<()> {
    let id = paypal.create_plan(product_id, plan).await?;
    store::save_catalog(&state.pg, plan.key(), &id).await?;
    println!("Piano {label}: creato ({id})");
    Ok(())
}
