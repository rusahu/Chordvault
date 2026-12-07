export interface PendingCorrectionSummary {
  id: number;
  title: string;
  parent_id: number;
  submitter: string;
  created_at: string;
  needs_target: boolean;
}
