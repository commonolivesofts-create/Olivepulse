/**
 * The application's name and tagline in one place (Stage 19 brief: "application name controlled through centralized
 * configuration"). Set VITE_APP_NAME / VITE_APP_TAGLINE in client/.env to change them without touching the code.
 */
export const APP_NAME = import.meta.env.VITE_APP_NAME || 'OlivePulse';
export const APP_TAGLINE = import.meta.env.VITE_APP_TAGLINE || 'Tasks + Attendance';
