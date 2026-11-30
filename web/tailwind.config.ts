import type { Config } from "tailwindcss";

export default {
	content: ["./app/**/{**,.client,.server}/**/*.{js,jsx,ts,tsx}"],
	theme: {
		extend: {
			// Sistema di design "editoriale": neri neutri, linee sottili e un solo accento (il viola del logo).
			// I valori sono anche in app/tailwind.css come variabili CSS.
			colors: {
				ink: { DEFAULT: '#0a0a0b', 2: '#111113', 3: '#18181b', 4: '#202024' },
				line: { DEFAULT: 'rgba(255,255,255,0.08)', strong: 'rgba(255,255,255,0.14)' },
				primary: { DEFAULT: '#7b61ff', hover: '#8f7aff', soft: '#b3a6ff' },
				secondary: '#8b5cf6',
				accent: '#61cbf2',
				background: '#0a0a0b',
				surface: '#111113',
			},
			fontFamily: {
				sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
				display: ['"Inter Tight"', 'Inter', 'system-ui', 'sans-serif'],
			},
			letterSpacing: {
				eyebrow: '0.16em',
			},
			maxWidth: {
				page: '1440px',
			},
			animation: {
				'detail-backdrop': 'detailBackdrop 1.4s cubic-bezier(0.22, 1, 0.36, 1) both',
				'detail-fade-up': 'detailFadeUp 0.7s cubic-bezier(0.22, 1, 0.36, 1) both',
				'hero-progress': 'heroProgress linear forwards',
				marquee: 'marquee linear infinite',
				'marquee-reverse': 'marquee linear infinite reverse',
				progress: 'progress 3s linear',
				'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
				'fade-in-up': 'fadeInUp 0.8s ease-out forwards',
				'fade-in-right': 'fadeInRight 0.6s ease-out forwards',
			},
			keyframes: {
				detailBackdrop: {
					'0%': { opacity: '0', transform: 'scale(1.06)' },
					'100%': { opacity: '1', transform: 'scale(1)' },
				},
				// Le righe dei commenti contengono la lista ripetuta 3 volte: scorrono di un terzo e ripartono
				marquee: {
					'0%': { transform: 'translate3d(0, 0, 0)' },
					'100%': { transform: 'translate3d(-33.333%, 0, 0)' },
				},
				heroProgress: {
					'0%': { transform: 'scaleX(0)' },
					'100%': { transform: 'scaleX(1)' },
				},
				detailFadeUp: {
					'0%': { opacity: '0', transform: 'translateY(10px)' },
					'100%': { opacity: '1', transform: 'translateY(0)' },
				},
				progress: {
					'0%': {
						width: '0%'
					},
					'100%': {
						width: '100%'
					}
				},
				fadeInUp: {
					'0%': { opacity: '0', transform: 'translateY(20px)' },
					'100%': { opacity: '1', transform: 'translateY(0)' },
				},
				fadeInRight: {
					'0%': { opacity: '0', transform: 'translateX(20px)' },
					'100%': { opacity: '1', transform: 'translateX(0)' },
				}
			},
			screens: {
				'small-screen': '320px'
			},
		}
	},
	plugins: [require('daisyui'), require('tailwind-scrollbar-hide'), require("tailwindcss-animate")],
	daisyui: {
		themes: ["dark"],
	},

} satisfies Config;
