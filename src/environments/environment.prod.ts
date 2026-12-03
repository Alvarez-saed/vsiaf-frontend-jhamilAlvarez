declare const DEMO_MODE: boolean;
declare const API_URL: string;

export const environment = {
  production: true,
  demoMode: typeof DEMO_MODE !== 'undefined' ? DEMO_MODE : false,
  apiUrl:
    typeof API_URL !== 'undefined'
      ? API_URL
      : 'https://vsiaf-backend-jhamilalvarez-ysky.onrender.com',
};
