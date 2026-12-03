declare const DEMO_MODE: boolean;
declare const API_URL: string;

export const environment = {
  production: false,
  demoMode: typeof DEMO_MODE !== 'undefined' ? DEMO_MODE : true,
  apiUrl: typeof API_URL !== 'undefined' ? API_URL : 'http://localhost:8081',
};
