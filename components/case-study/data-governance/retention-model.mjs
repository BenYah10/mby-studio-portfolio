// Pure, illustrative public model. No production systems or data.
// Dates are ISO calendar days (UTC), not production timestamps.
export const statuses = ["pending","review","approved","published","rejected","withdrawn"];
const DAY = 86400000;
function date(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new RangeError("invalid date");
  const d = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(+d) || d.toISOString().slice(0,10) !== value) throw new RangeError("invalid date");
  return d;
}
const iso = d => d.toISOString().slice(0,10);
const add = (d,n) => iso(new Date(+d+n*DAY));
function annual(d) {
  const year=d.getUTCFullYear()+1, month=d.getUTCMonth();
  return iso(new Date(Date.UTC(year,month,Math.min(d.getUTCDate(),new Date(Date.UTC(year,month+1,0)).getUTCDate()))));
}
export function evaluateRetention(input) {
  if (!statuses.includes(input.status)) throw new RangeError("invalid status");
  const base=date(input.reference), now=date(input.evaluation);
  if(base>now) throw new RangeError("future reference");
  const published=input.status==="published" || input.activePublication;
  const held=Boolean(input.hold);
  const reject=["rejected","withdrawn"].includes(input.status);
  const due=add(base,reject?30:90);
  const days=(+date(due)-+now)/DAY;
  let publicationReview=null, holdReview=null;
  if(published) {
    const p=date(input.publicationReviewAnchor);
    if(p>now||(!reject&&p<base)) throw new RangeError("invalid publication anchor");
    publicationReview=annual(p);
  }
  if(held) {
    const h=date(input.holdReviewAnchor);
    if(h>now||(!reject&&h<base)) throw new RangeError("invalid hold anchor");
    holdReview=input.holdReviewDate||add(h,90);
    if(date(holdReview)<h) throw new RangeError("invalid hold review");
  }
  const trace=[
    {rule:reject?"BR-RET-30":"BR-RET-90",outcome:reject?"30":"90"},
    {rule:"BR-PUBLICATION",outcome:published?"yes":"no"},
    {rule:"BR-HOLD",outcome:held?"yes":"no"}
  ];
  const state=published||held?"protected":days<=0?"eligible":days<=30?"near":"scheduled";
  trace.push({rule:"BR-DEADLINE",outcome:days<=0?"reached":days<=30?"near":"future"});
  trace.push({rule:"BR-ELIGIBILITY",outcome:state});
  return {due,days,state,published,held,publicationReview,holdReview,
    publicationReviewDue:publicationReview!==null&&publicationReview<=input.evaluation,
    holdReviewDue:holdReview!==null&&holdReview<=input.evaluation,
    publicationReviewNear:publicationReview!==null&&publicationReview>input.evaluation&&(+date(publicationReview)-+now)/DAY<=30,
    holdReviewNear:holdReview!==null&&holdReview>input.evaluation&&(+date(holdReview)-+now)/DAY<=30,trace};
}
