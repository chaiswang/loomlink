export {};
declare global {
  interface Window {
    __MANUS_CONFIG__?: {
      projectId: string;
      oauthPortalUrl: string;
      apiUrl: string;
      apiBrowserKey: string;
      authProvider?: "manus" | "firebase-password" | "username-password";
      firebase?: {
        apiKey: string;
        authDomain: string;
        projectId: string;
        appId: string;
      } | null;
    };
  }
}
