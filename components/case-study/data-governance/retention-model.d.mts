export type Status = "pending"|"review"|"approved"|"published"|"rejected"|"withdrawn";
export const statuses: Status[];
export type RetentionInput = { status: Status; reference: string; evaluation: string; activePublication: boolean; hold: boolean; publicationReviewAnchor: string; holdReviewAnchor: string; holdReviewDate?: string };
export type RetentionResult = { due:string; days:number; state:"protected"|"eligible"|"near"|"scheduled"; published:boolean; held:boolean; publicationReview:string|null; holdReview:string|null; publicationReviewDue:boolean; holdReviewDue:boolean; publicationReviewNear:boolean; holdReviewNear:boolean; trace:{rule:string;outcome:string}[] };
export function evaluateRetention(input:RetentionInput):RetentionResult;
