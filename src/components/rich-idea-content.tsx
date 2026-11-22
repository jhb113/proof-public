"use client";

import Image from "next/image";
import { Fragment, type ReactNode } from "react";
import { safeRichLink, validateRichContent, type RichNode } from "@/lib/ideas/rich-content";
import "./rich-editor.css";

/** Render a validated AST with React escaping. Never inject HTML. */
export function RichIdeaContent({ content, imageUrls = {} }: { content: unknown; imageUrls?: Record<string,string> }) {
  const document = validateRichContent(content).data;
  if (!document) return <p className="info-note">이 본문 형식을 표시할 수 없습니다.</p>;
  const render = (node: RichNode, key: string): ReactNode => {
    const children = node.content?.map((child,index)=>render(child,`${key}-${index}`));
    switch(node.type) {
      case "text": {
        let text:ReactNode = node.text;
        for (const [index,mark] of (node.marks ?? []).entries()) {
          const id=`${key}-mark-${index}`;
          if(mark.type==="bold")text=<strong key={id}>{text}</strong>;
          if(mark.type==="italic")text=<em key={id}>{text}</em>;
          if(mark.type==="underline")text=<u key={id}>{text}</u>;
          if(mark.type==="strike")text=<s key={id}>{text}</s>;
          if(mark.type==="code")text=<code key={id}>{text}</code>;
          if(mark.type==="link")text=<a key={id} href={safeRichLink(mark.attrs?.href) ?? undefined} target="_blank" rel="nofollow noopener noreferrer">{text}</a>;
        }
        return <Fragment key={key}>{text}</Fragment>;
      }
      case "doc":return <Fragment key={key}>{children}</Fragment>;
      case "paragraph":return <p key={key}>{children?.length ? children : <br/>}</p>;
      case "heading":return node.attrs?.level===1 ? <h2 key={key}>{children}</h2> : node.attrs?.level===2 ? <h3 key={key}>{children}</h3> : <h4 key={key}>{children}</h4>;
      case "hardBreak":return <br key={key}/>;
      case "horizontalRule":return <hr key={key}/>;
      case "bulletList":return <ul key={key}>{children}</ul>;
      case "orderedList":return <ol key={key} start={Number(node.attrs?.start ?? 1)}>{children}</ol>;
      case "listItem":return <li key={key}>{children}</li>;
      case "blockquote":return <blockquote key={key}>{children}</blockquote>;
      case "codeBlock":return <pre key={key}><code>{children}</code></pre>;
      case "table":return <div className="rich-table-scroll" key={key}><table><tbody>{children}</tbody></table></div>;
      case "tableRow":return <tr key={key}>{children}</tr>;
      case "tableCell":return <td key={key} colSpan={Number(node.attrs?.colspan ?? 1)} rowSpan={Number(node.attrs?.rowspan ?? 1)}>{children}</td>;
      case "tableHeader":return <th key={key} colSpan={Number(node.attrs?.colspan ?? 1)} rowSpan={Number(node.attrs?.rowspan ?? 1)}>{children}</th>;
      case "image": {
        const path=String(node.attrs?.path ?? ""), url=imageUrls[path];
        return <figure key={key} className={`rich-image rich-image-${node.attrs?.align ?? "center"}`} style={{width:`${Number(node.attrs?.width ?? 100)}%`}}>
          {url ? <Image src={url} alt={String(node.attrs?.alt ?? "")} width={1200} height={800} unoptimized style={{width:"100%",height:"auto"}} onError={event=>{if(!event.currentTarget.src.endsWith("/project-fallback.svg"))event.currentTarget.src="/project-fallback.svg";}}/> : <div className="rich-image-unavailable" role="img" aria-label={String(node.attrs?.alt || "이미지를 불러올 수 없습니다")}>이미지를 불러올 수 없습니다. 페이지를 새로고침해주세요.</div>}
          {node.attrs?.caption ? <figcaption>{String(node.attrs.caption)}</figcaption> : null}
        </figure>;
      }
      default:return null;
    }
  };
  return <div className="rich-document">{render(document,"document")}</div>;
}
