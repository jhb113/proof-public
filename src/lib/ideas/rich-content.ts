/** Version-one Tiptap document allowlist. No raw HTML or persisted URLs. */
export type RichMark = { type: string; attrs?: Record<string, unknown> };
export type RichNode = { type: string; text?: string; attrs?: Record<string, unknown>; marks?: RichMark[]; content?: RichNode[] };
export type RichDocument = { type: "doc"; content: RichNode[] };
export const maxIdeaImages = 24;
export const maxRichBytes = 262144;
export const storageImagePath = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;
export function safeRichLink(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 1000 || /[\u0000-\u0020\u007f]/.test(value)) return null;
  try { const url = new URL(value); return ["https:","http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null; } catch { return null; }
}
const allowed = new Set(["doc","paragraph","heading","text","bulletList","orderedList","listItem","blockquote","codeBlock","hardBreak","horizontalRule","image","table","tableRow","tableCell","tableHeader"]);
const leaf = new Set(["text","image","hardBreak","horizontalRule"]);
export function validateRichContent(value: unknown): { data?: RichDocument; error?: string } {
  try {
    if (!value || typeof value !== "object" || new TextEncoder().encode(JSON.stringify(value)).length > maxRichBytes) throw Error();
    let count = 0, characters = 0, images = 0;
    const visit = (input: unknown, depth: number, parent: string): RichNode => {
      if (++count > 5000 || depth > 12 || !input || typeof input !== "object" || Array.isArray(input)) throw Error();
      const node = input as RichNode;
      if (!allowed.has(node.type) || (node.type === "doc" && parent !== "") || Object.keys(node).some(key => !["type","text","attrs","marks","content"].includes(key))) throw Error();
      const attrs = node.attrs ?? {};
      if (typeof attrs !== "object" || Array.isArray(attrs)) throw Error();
      const result: RichNode = { type: node.type };
      if (node.type === "text") {
        if (typeof node.text !== "string" || !node.text.length) throw Error();
        characters += node.text.length; if (characters > 80000) throw Error(); result.text = node.text;
      } else if (node.text !== undefined) throw Error();
      const keys: Record<string,string[]> = { heading:["level"], orderedList:["start","type"], codeBlock:["language"], image:["path","id","alt","caption","width","align"], tableCell:["colspan","rowspan","colwidth","align"], tableHeader:["colspan","rowspan","colwidth","align"] };
      if (Object.keys(attrs).some(key => !(keys[node.type] ?? []).includes(key))) throw Error();
      if (node.type === "heading") { if (![1,2,3].includes(Number(attrs.level))) throw Error(); result.attrs = {level:Number(attrs.level)}; }
      if (node.type === "orderedList") { const start=attrs.start ?? 1; if (!Number.isSafeInteger(start) || Number(start)<1 || Number(start)>10000) throw Error(); result.attrs={start}; }
      if (node.type === "codeBlock" && attrs.language) { if (typeof attrs.language !== "string" || !/^[\w+#-]{1,40}$/.test(attrs.language)) throw Error(); result.attrs={language:attrs.language}; }
      if (node.type === "image") {
        if (++images > maxIdeaImages || typeof attrs.path !== "string" || !storageImagePath.test(attrs.path)) throw Error();
        const alt=attrs.alt ?? "", caption=attrs.caption ?? "", width=attrs.width ?? 100, align=attrs.align ?? "center";
        if (typeof alt!=="string" || alt.length>300 || typeof caption!=="string" || caption.length>500 || typeof width!=="number" || !Number.isFinite(width) || width<25 || width>100 || !["left","center","right"].includes(String(align))) throw Error();
        if (attrs.id != null && (typeof attrs.id!=="string" || !/^[\w-]{1,64}$/.test(attrs.id))) throw Error();
        result.attrs={path:attrs.path,alt,caption,width,align,...(attrs.id ? {id:attrs.id} : {})};
      }
      if (["tableCell","tableHeader"].includes(node.type)) {
        const colspan=attrs.colspan ?? 1,rowspan=attrs.rowspan ?? 1;
        if (![colspan,rowspan].every(n=>Number.isSafeInteger(n) && Number(n)>=1 && Number(n)<=20)) throw Error();
        const colwidth=attrs.colwidth;
        if (colwidth != null && (!Array.isArray(colwidth) || colwidth.length>20 || colwidth.some(n=>!Number.isSafeInteger(n)||n<25||n>1200))) throw Error();
        if (attrs.align != null && !["left","center","right","justify"].includes(String(attrs.align))) throw Error();
        result.attrs={colspan,rowspan,...(colwidth ? {colwidth} : {}),...(attrs.align != null ? {align:attrs.align} : {})};
      }
      if (node.marks !== undefined) {
        if (node.type!=="text" || !Array.isArray(node.marks) || node.marks.length>6) throw Error();
        result.marks=node.marks.map(mark=>{
          if (!mark || !["bold","italic","underline","strike","code","link"].includes(mark.type)) throw Error();
          if (mark.type!=="link") return {type:mark.type};
          const href=safeRichLink(mark.attrs?.href); if (!href) throw Error(); return {type:"link",attrs:{href}};
        });
      }
      if (node.content !== undefined) {
        if (leaf.has(node.type) || !Array.isArray(node.content)) throw Error();
        result.content=node.content.map(child=>visit(child,depth+1,node.type));
      }
      if (node.type === "doc" && !Array.isArray(node.content)) throw Error();
      const children = result.content ?? [];
      if (["paragraph","heading"].includes(node.type) && children.some(n=>!["text","hardBreak"].includes(n.type))) throw Error();
      if (["bulletList","orderedList"].includes(node.type) && children.some(n=>n.type!=="listItem")) throw Error();
      if (node.type==="table" && (children.length>50 || children.some(n=>n.type!=="tableRow"))) throw Error();
      if (node.type==="tableRow" && (children.length>12 || children.some(n=>!["tableCell","tableHeader"].includes(n.type)))) throw Error();
      return result;
    };
    const result=visit(value,0,""); if(result.type!=="doc") throw Error();
    return {data:result as RichDocument};
  } catch { return {error:"상세 본문의 형식·링크·이미지를 확인해주세요. 본문 80,000자, 이미지 24개, JSON 256KB까지 지원합니다."}; }
}
export function richMediaPaths(doc: RichDocument | null | undefined): string[] {
  const paths = new Set<string>();
  const walk=(node:RichNode)=>{if(node.type==="image" && typeof node.attrs?.path==="string")paths.add(node.attrs.path);node.content?.forEach(walk);};
  if(doc)walk(doc); return [...paths];
}
export function richPlainText(doc: RichDocument | null | undefined): string {
  const walk=(node:RichNode):string=>node.type==="text" ? node.text ?? "" : node.type==="image" ? "" : (node.content?.map(walk).join(["paragraph","heading"].includes(node.type) ? "" : "\n") ?? "");
  return doc ? walk(doc).trim() : "";
}
export function legacyRichContent(text = "", paths: string[] = []): RichDocument {
  return withRichImageIds({type:"doc",content:[...text.split(/\r?\n/).map(line=>({type:"paragraph",...(line ? {content:[{type:"text",text:line}]} : {})})),...paths.filter(path=>storageImagePath.test(path)).map(path=>({type:"image",attrs:{path,alt:"기존 첨부 이미지",caption:"",width:100,align:"center"}}))]});
}
/** Stable identities make legacy/no-ID image replacement target one node. */
export function withRichImageIds(document: RichDocument): RichDocument {
  const seen=new Set<string>();let sequence=0;
  const visit=(node:RichNode):RichNode=>{
    const result={...node,...(node.content ? {content:node.content.map(visit)} : {})};
    if(node.type!=="image")return result;
    let id=typeof node.attrs?.id==="string" ? node.attrs.id : "";
    while(!id || seen.has(id))id=`image-${++sequence}-${String(node.attrs?.path ?? "").split("/").pop()?.split(".")[0] ?? "legacy"}`;
    seen.add(id);return {...result,attrs:{...node.attrs,id}};
  };
  return {type:"doc",content:document.content.map(visit)};
}
