import type { Config } from 'tailwindcss'
import animatePlugin from 'tailwindcss-animate'
import typographyPlugin from '@tailwindcss/typography'
import aspectRatioPlugin from '@tailwindcss/aspect-ratio'

export default {
  darkMode: ['class'],
  content: [
    './pages/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './app/**/*.{ts,tsx}',
    './src/**/*.{ts,tsx}',
  ],
  prefix: '',
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: {
        sm: '640px',
        md: '768px',
        lg: '1024px',
        xl: '1280px',
        '2xl': '1400px',
      },
    },
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        monogram: ['Cormorant Garamond', 'Georgia', 'serif'],
      },
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        /* LFG Clinic — Premium Design System 1.0 */
        petro: {
          DEFAULT: '#173D3B',
          hover: '#1E4F4C',
          soft: '#2A615D',
          tint: '#E7EFEF',
          deep: '#0F2C2A',
        },
        champagne: {
          DEFAULT: '#B49A73',
          light: '#F3EDE2',
          soft: '#CBB795',
          dark: '#8F774F',
        },
        ink: {
          DEFAULT: '#202B33',
          soft: '#5A6B75',
        },
        surface: {
          DEFAULT: '#FFFFFF',
          page: '#F5F7F8',
          border: '#E2E8E7',
        },
        success: {
          DEFAULT: '#27845E',
        },
        warn: {
          DEFAULT: '#C28B35',
        },
        alert: {
          DEFAULT: '#C54B4B',
        },
        /* Legados renomeados para os novos tokens — classes antigas
           (espresso/terracotta/gold/warm) continuam resolvendo, agora na
           identidade verde-petróleo/champagne, para não quebrar páginas
           internas fora do escopo deste redesign. */
        espresso: {
          DEFAULT: '#202B33',
          dark: '#141C22',
          light: '#3C4B55',
          soft: '#5A6B75',
        },
        terracotta: {
          DEFAULT: '#173D3B',
          hover: '#1E4F4C',
          dark: '#0F2C2A',
          light: '#E7EFEF',
          bg: '#F0F5F4',
        },
        gold: {
          DEFAULT: '#B49A73',
          bright: '#CBB795',
          dark: '#9A8258',
          light: '#F3EDE2',
        },
        warm: {
          bg: '#F5F7F8',
          card: '#FFFFFF',
          border: '#E2E8E7',
          input: '#FFFFFF',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      boxShadow: {
        subtle: '0 2px 10px rgba(23, 61, 59, 0.05)',
        elevation: '0 8px 30px rgba(23, 61, 59, 0.10)',
      },
    },
  },
  plugins: [animatePlugin, typographyPlugin, aspectRatioPlugin],
} satisfies Config
