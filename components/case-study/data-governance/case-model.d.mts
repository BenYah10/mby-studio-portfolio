import type {Status, RetentionResult} from "./retention-model.mjs";
export type CaseInput={status:Status;creation:string;evaluation:string;decisionDate:string;activePublication:boolean;publicationDate:string;lastPublicationReview:string;hold:boolean;holdDate:string;lastHoldReview:string;holdReviewDate:string};
export type Alert={type:"retention"|"publication"|"hold";due:string;days:number;level:"none"|"preventive"|"priority"|"urgent"|"reached"|"overdue"};
export type CaseResult=RetentionResult&{initialDue:string;reference:string;duration:number;alerts:Alert[]};
export function evaluateCase(input:CaseInput):CaseResult;
export function shift(date:string,days:number):string;
export const base:CaseInput;
export type Scenario={id:string;group:"normal"|"publication"|"hold"|"alerts";title:{fr:string;en:string};description:{fr:string;en:string};input:CaseInput};
export const scenarios:Scenario[];
