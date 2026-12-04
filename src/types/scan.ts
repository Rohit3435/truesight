/** Data saved temporarily in the browser while the current demo flow runs. */
export interface DemoScanData {
  name: string;
  platform: string;
  link: string;
  behavioralScore: number;
  scanStartTime: string;
  isLinkedIn: boolean;
}

/** A category displayed in a completed social-profile report. */
export interface ScanCategory {
  name: string;
  score: number;
  level: string;
  description: string;
  details: string;
}
