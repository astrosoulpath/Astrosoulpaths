import type { ReportSection, ReportValue } from "./report-sections";
import s from "./kundli-premium.module.css";
function Value({value}:{value:ReportValue}){
 if(typeof value!=="object")return <span dir="auto">{String(value)}</span>;
 if(Array.isArray(value))return <ol className={s.sourceList}>{value.map((item,index)=><li key={index}><Value value={item}/></li>)}</ol>;
 return <dl className={s.sourceFields}>{Object.entries(value).map(([key,item])=><div key={key}><dt>{key.replace(/_/g," ")}</dt><dd><Value value={item}/></dd></div>)}</dl>;
}
export default function ExtendedKundliReport({sections, expanded = false, readerMode = false}:{sections?:ReportSection[]; expanded?:boolean; readerMode?:boolean}){
 if(!sections?.length)return null;
 if(readerMode){
  const readings=sections.filter(section=>section.key.startsWith("analysis-")),supporting=sections.filter(section=>!section.key.startsWith("analysis-"));
  return <section className={s.extended} aria-label="Your personal interpretations"><div className="grid gap-5 lg:grid-cols-2">{readings.map(section=><article id={"kundli-"+section.key} key={section.key} className="rounded-2xl border border-[#D4AF37]/30 bg-[#FAF7F0] p-6"><h3 className="mb-4 text-xl font-semibold text-[#0B1026]">{section.title}</h3><div className="whitespace-pre-line text-base leading-8 text-[#263850]"><Value value={section.value}/></div>{section.truncated&&<p className="mt-3 text-sm">Read the full guidance in your report PDF.</p>}</article>)}</div>{supporting.length>0&&<details className="mt-5 rounded-xl border border-[#D4AF37]/30 p-4"><summary className="cursor-pointer font-semibold">Chart details supporting your guidance</summary>{supporting.map(section=><details key={section.key} id={"kundli-"+section.key} className={s.report}><summary>{section.title}</summary><Value value={section.value}/></details>)}</details>}<p className="mt-5 text-sm leading-relaxed">Astrology offers interpretive guidance, not certainty. Health and financial guidance do not replace advice from qualified professionals. Spiritual suggestions are optional.</p></section>;
 }

 return <section className={s.extended} aria-labelledby="extended-report-title"><h3 id="extended-report-title">Detailed calculation and interpretation</h3><p>Fields supplied by the shared backend, in their recorded language. Missing sections are omitted. No new predictions, positions or dates are calculated here. Technical field labels are preserved; spiritual guidance is optional and does not replace professional advice.</p><nav aria-label="Detailed report sections">{sections.map(section=><a key={section.key} href={"#kundli-"+section.key}>{section.title}</a>)}</nav>{sections.map(section=><details open={expanded || undefined} className={s.report} id={"kundli-"+section.key} key={section.key}><summary>{section.title}</summary><Value value={section.value}/>{section.truncated&&<p role="note">This section exceeds the display limit. Additional supplied entries are omitted from this view; use the authorized full report PDF where available.</p>}</details>)}</section>;
}
