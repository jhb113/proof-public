"use client";

import { Node, type JSONContent } from "@tiptap/core";
import { TableKit } from "@tiptap/extension-table";
import { NodeSelection } from "@tiptap/pm/state";
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type ReactNodeViewProps,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  ImagePlus,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Quote,
  Redo2,
  RotateCcw,
  Table2,
  Trash2,
  Undo2,
} from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  maxIdeaImages,
  safeRichLink,
  type RichDocument,
  type RichNode,
} from "@/lib/ideas/rich-content";

import "./rich-editor.css";

const maxImageBytes = 4 * 1024 * 1024;
const acceptedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

type UploadState = {
  file: File;
  previewUrl: string;
  progress: number;
  status: "uploading" | "failed";
  error?: string;
  replacement?: boolean;
};

type ImageContextValue = {
  imageUrls: Record<string, string>;
  uploads: Record<string, UploadState>;
  replace: (id: string) => void;
  retry: (id: string) => void;
};

const ImageContext = createContext<ImageContextValue | null>(null);

function nodeId() {
  return globalThis.crypto?.randomUUID?.() ?? `image-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function clampWidth(value: unknown) {
  const number = typeof value === "number" ? value : Number(value);
  return Math.max(25, Math.min(100, Number.isFinite(number) ? number : 100));
}

function imageCount(document: JSONContent | RichDocument) {
  const images = new Set<string>();
  const visit = (node: JSONContent | RichNode) => {
    if (node.type === "image") {
      const path = typeof node.attrs?.path === "string" ? node.attrs.path : "";
      const id = typeof node.attrs?.id === "string" ? node.attrs.id : "";
      images.add(path || `pending:${id}`);
    }
    node.content?.forEach(visit);
  };
  visit(document);
  return images.size;
}

function persistedDocument(document: JSONContent): RichDocument {
  const clean = (node: JSONContent): RichNode | null => {
    if (node.type === "image" && !node.attrs?.path) return null;
    const content = node.content?.map(clean).filter((item): item is RichNode => item !== null);
    return {
      type: node.type ?? "paragraph",
      ...(node.text !== undefined ? { text: node.text } : {}),
      ...(node.attrs ? { attrs: node.attrs } : {}),
      ...(node.marks ? { marks: node.marks } : {}),
      ...(content ? { content } : {}),
    };
  };
  const cleaned = clean(document);
  return cleaned?.type === "doc"
    ? (cleaned as RichDocument)
    : { type: "doc", content: [{ type: "paragraph" }] };
}

function findImagePosition(editor: NonNullable<ReturnType<typeof useEditor>>, id: string) {
  let found: number | null = null;
  editor.state.doc.descendants((node, position) => {
    if (node.type.name === "image" && node.attrs.id === id) {
      found = position;
      return false;
    }
    return found === null;
  });
  return found;
}

function moveImage(props: ReactNodeViewProps, direction: -1 | 1) {
  const position = props.getPos();
  if (typeof position !== "number") return;
  const { state, view } = props.editor;
  const size = props.node.nodeSize;

  if (direction < 0) {
    const previous = state.doc.resolve(position).nodeBefore;
    if (!previous) return;
    const destination = position - previous.nodeSize;
    const transaction = state.tr.delete(position, position + size).insert(destination, props.node);
    transaction.setSelection(NodeSelection.create(transaction.doc, destination));
    view.dispatch(transaction.scrollIntoView());
    return;
  }

  const next = state.doc.resolve(position + size).nodeAfter;
  if (!next) return;
  const destination = position + next.nodeSize;
  const transaction = state.tr.delete(position, position + size).insert(destination, props.node);
  transaction.setSelection(NodeSelection.create(transaction.doc, destination));
  view.dispatch(transaction.scrollIntoView());
}

function IdeaImageView(props: ReactNodeViewProps) {
  const context = useContext(ImageContext);
  const attrs = props.node.attrs as {
    path?: string;
    id?: string;
    alt?: string;
    caption?: string;
    width?: number;
    align?: "left" | "center" | "right";
  };
  const id = attrs.id ?? "";
  const upload = context?.uploads[id];
  const source = upload?.previewUrl || (attrs.path ? context?.imageUrls[attrs.path] : undefined);
  const alignment = attrs.align ?? "center";

  return (
    <NodeViewWrapper
      as="figure"
      className={`idea-editor-image is-${alignment}${props.selected ? " is-selected" : ""}`}
      data-drag-handle
      style={{ width: `${clampWidth(attrs.width)}%` }}
    >
      <div className="idea-editor-image-frame" contentEditable={false}>
        {source ? (
          // The URL is resolved in memory from a trusted Storage path and is never persisted in JSON.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={source} alt={attrs.alt ?? ""} draggable={false} />
        ) : (
          <div className="idea-editor-image-placeholder">이미지를 불러오는 중입니다.</div>
        )}
        {upload ? (
          <div className={`idea-editor-upload-overlay is-${upload.status}`} aria-live="polite">
            {upload.status === "uploading" ? (
              <>
                <span>업로드 {upload.progress}%</span>
                <progress max={100} value={upload.progress} />
              </>
            ) : (
              <>
                <span>{upload.error ?? "업로드에 실패했습니다."}</span>
                <button type="button" onClick={() => context?.retry(id)}>다시 시도</button>
              </>
            )}
          </div>
        ) : null}
      </div>

      <figcaption contentEditable={false}>
        <input
          aria-label="이미지 설명"
          maxLength={500}
          placeholder="이미지 설명을 입력하세요"
          value={attrs.caption ?? ""}
          onChange={(event) => props.updateAttributes({ caption: event.target.value })}
        />
      </figcaption>

      {props.selected ? (
        <div className="idea-editor-image-tools" contentEditable={false} aria-label="이미지 편집 도구">
          <label>
            대체 텍스트
            <input
              maxLength={300}
              value={attrs.alt ?? ""}
              onChange={(event) => props.updateAttributes({ alt: event.target.value })}
            />
          </label>
          <label>
            크기
            <select
              aria-label="이미지 크기"
              value={clampWidth(attrs.width)}
              onChange={(event) => props.updateAttributes({ width: Number(event.target.value) })}
            >
              {[25, 50, 75, 100].map((width) => <option key={width} value={width}>{width}%</option>)}
            </select>
          </label>
          <div className="idea-editor-image-tool-group" aria-label="이미지 정렬">
            <ToolButton label="왼쪽 정렬" active={alignment === "left"} onClick={() => props.updateAttributes({ align: "left" })}><AlignLeft /></ToolButton>
            <ToolButton label="가운데 정렬" active={alignment === "center"} onClick={() => props.updateAttributes({ align: "center" })}><AlignCenter /></ToolButton>
            <ToolButton label="오른쪽 정렬" active={alignment === "right"} onClick={() => props.updateAttributes({ align: "right" })}><AlignRight /></ToolButton>
          </div>
          <div className="idea-editor-image-tool-group">
            <ToolButton label="이미지 위로 이동" onClick={() => moveImage(props, -1)}><ArrowUp /></ToolButton>
            <ToolButton label="이미지 아래로 이동" onClick={() => moveImage(props, 1)}><ArrowDown /></ToolButton>
            <ToolButton label="이미지 교체" onClick={() => context?.replace(id)}><RotateCcw /></ToolButton>
            <ToolButton label="이미지 삭제" tone="danger" onClick={props.deleteNode}><Trash2 /></ToolButton>
          </div>
        </div>
      ) : null}
    </NodeViewWrapper>
  );
}

const IdeaImage = Node.create({
  name: "image",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      path: { default: "" },
      id: { default: null },
      alt: { default: "" },
      caption: { default: "" },
      width: { default: 100 },
      align: { default: "center" },
    };
  },
  // Deliberately no parseHTML rule: pasted or dropped external <img> elements are ignored.
  renderHTML({ HTMLAttributes }) {
    const { path, id, alt, caption, width, align } = HTMLAttributes;
    return ["figure", { "data-image-path": path, "data-image-id": id, "data-width": width, "data-align": align }, ["span", alt || caption || "이미지"]];
  },
  addNodeView() {
    return ReactNodeViewRenderer(IdeaImageView);
  },
});

type ToolButtonProps = {
  label: string;
  active?: boolean;
  disabled?: boolean;
  tone?: "default" | "danger";
  onClick: () => void;
  children: React.ReactNode;
};

function ToolButton({ label, active, disabled, tone = "default", onClick, children }: ToolButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active || undefined}
      className={`idea-editor-tool${active ? " is-active" : ""}${tone === "danger" ? " is-danger" : ""}`}
      disabled={disabled}
      title={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export type IdeaRichEditorProps = {
  value: RichDocument;
  onChange: (document: RichDocument) => void;
  imageUrls: Record<string, string>;
  uploadImage: (file: File, onProgress: (percent: number) => void) => Promise<{ path: string; url: string }>;
  onBusyChange?: (busy: boolean) => void;
};

export function IdeaRichEditor({ value, onChange, imageUrls, uploadImage, onBusyChange }: IdeaRichEditorProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const replaceIdRef = useRef<string | null>(null);
  const uploadRef = useRef<Record<string, UploadState>>({});
  const lastEmittedRef = useRef(JSON.stringify(value));
  const [uploads, setUploads] = useState<Record<string, UploadState>>({});
  const [uploadedUrls, setUploadedUrls] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);

  const editor = useEditor({
    immediatelyRender: false,
    content: value,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: false,
          linkOnPaste: false,
          isAllowedUri: (url) => safeRichLink(url) !== null,
          HTMLAttributes: { rel: "nofollow noopener noreferrer", target: "_blank" },
        },
      }),
      TableKit.configure({ table: { resizable: true, renderWrapper: true } }),
      IdeaImage,
    ],
    editorProps: {
      attributes: {
        class: "rich-document idea-editor-content",
        "aria-label": "아이디어 상세 내용",
      },
      handlePaste(view, event) {
        if (event.clipboardData?.files.length) return false;
        const html = event.clipboardData?.getData("text/html") ?? "";
        if (!/<img\b/i.test(html)) return false;
        event.preventDefault();
        const text = event.clipboardData?.getData("text/plain") ?? "";
        if (text) view.dispatch(view.state.tr.insertText(text));
        return true;
      },
    },
    onUpdate({ editor: currentEditor }) {
      const document = persistedDocument(currentEditor.getJSON());
      lastEmittedRef.current = JSON.stringify(document);
      onChange(document);
    },
  });

  useEffect(() => {
    uploadRef.current = uploads;
    const busy = Object.values(uploads).some((upload) => upload.status === "uploading");
    onBusyChange?.(busy);
  }, [onBusyChange, uploads]);

  useEffect(() => () => {
    Object.values(uploadRef.current).forEach((upload) => URL.revokeObjectURL(upload.previewUrl));
  }, []);

  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);

  useEffect(() => {
    if (!editor) return;
    const incoming = JSON.stringify(value);
    if (incoming === lastEmittedRef.current) return;
    if (incoming !== JSON.stringify(persistedDocument(editor.getJSON()))) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
    lastEmittedRef.current = incoming;
  }, [editor, value]);

  const updateUpload = useCallback((id: string, update: Partial<UploadState>) => {
    setUploads((current) => current[id] ? { ...current, [id]: { ...current[id], ...update } } : current);
  }, []);

  const finishUpload = useCallback((id: string) => {
    setUploads((current) => {
      const upload = current[id];
      if (!upload) return current;
      URL.revokeObjectURL(upload.previewUrl);
      const next = { ...current };
      delete next[id];
      return next;
    });
  }, []);

  const runUpload = useCallback(async (id: string, file: File) => {
    if (!editor) return;
    updateUpload(id, { status: "uploading", progress: 0, error: undefined });
    try {
      const result = await uploadImage(file, (percent) => {
        updateUpload(id, { progress: Math.max(0, Math.min(100, Math.round(percent))) });
      });
      const position = findImagePosition(editor, id);
      if (position === null) {
        finishUpload(id);
        return;
      }
      const node = editor.state.doc.nodeAt(position);
      if (!node || node.type.name !== "image") {
        finishUpload(id);
        return;
      }
      setUploadedUrls((current) => ({ ...current, [result.path]: result.url }));
      editor.view.dispatch(editor.state.tr.setNodeMarkup(position, undefined, { ...node.attrs, path: result.path }));
      finishUpload(id);
    } catch (error) {
      updateUpload(id, {
        status: "failed",
        error: error instanceof Error ? error.message : "업로드에 실패했습니다.",
      });
    }
  }, [editor, finishUpload, updateUpload, uploadImage]);

  const validateFile = useCallback((file: File) => {
    if (!acceptedImageTypes.has(file.type)) return "JPG, PNG, WebP 이미지만 사용할 수 있습니다.";
    if (file.size > maxImageBytes) return "이미지는 한 장당 4MB 이하여야 합니다.";
    return null;
  }, []);

  const beginUpload = useCallback((file: File, replacementId?: string | null) => {
    if (!editor) return;
    const validation = validateFile(file);
    if (validation) {
      setMessage(validation);
      return;
    }
    if (!replacementId && imageCount(editor.getJSON()) >= maxIdeaImages) {
      setMessage(`본문 이미지는 최대 ${maxIdeaImages}장까지 추가할 수 있습니다.`);
      return;
    }
    setMessage(null);
    const id = replacementId || nodeId();
    const previewUrl = URL.createObjectURL(file);
    setUploads((current) => {
      const previous = current[id];
      if (previous) URL.revokeObjectURL(previous.previewUrl);
      return { ...current, [id]: { file, previewUrl, progress: 0, status: "uploading", replacement: Boolean(replacementId) } };
    });
    if (!replacementId) {
      editor.chain().focus().insertContent({
        type: "image",
        attrs: { path: "", id, alt: file.name.replace(/\.[^.]+$/, ""), caption: "", width: 100, align: "center" },
      }).run();
    }
    void runUpload(id, file);
  }, [editor, runUpload, validateFile]);

  const retryUpload = useCallback((id: string) => {
    const upload = uploadRef.current[id];
    if (upload) void runUpload(id, upload.file);
  }, [runUpload]);

  const requestReplace = useCallback((id: string) => {
    replaceIdRef.current = id;
    inputRef.current?.click();
  }, []);

  const contextValue = useMemo<ImageContextValue>(() => ({
    imageUrls: { ...imageUrls, ...uploadedUrls },
    uploads,
    replace: requestReplace,
    retry: retryUpload,
  }), [imageUrls, requestReplace, retryUpload, uploadedUrls, uploads]);

  const chooseLink = useCallback(() => {
    if (!editor) return;
    const previous = editor.getAttributes("link").href as string | undefined;
    const entered = window.prompt("연결할 주소를 입력하세요. (http 또는 https)", previous ?? "https://");
    if (entered === null) return;
    if (!entered.trim()) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    const href = safeRichLink(entered.trim());
    if (!href) {
      setMessage("http 또는 https로 시작하는 안전한 주소를 입력해주세요.");
      return;
    }
    setMessage(null);
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
  }, [editor]);

  const handlePaste = useCallback((event: React.ClipboardEvent<HTMLDivElement>) => {
    if (!editor) return;
    const files = [...event.clipboardData.files].filter((file) => file.type.startsWith("image/"));
    if (files.length) {
      event.preventDefault();
      files.forEach((file) => beginUpload(file));
      return;
    }
    const html = event.clipboardData.getData("text/html");
    if (/<img\b/i.test(html)) {
      event.preventDefault();
      const text = event.clipboardData.getData("text/plain");
      if (text) editor.commands.insertContent(text);
      setMessage("외부 이미지 주소는 붙여넣을 수 없습니다. 이미지를 직접 업로드해주세요.");
    }
  }, [beginUpload, editor]);

  const handleDrop = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    if (!editor) return;
    const files = [...event.dataTransfer.files].filter((file) => file.type.startsWith("image/"));
    if (!files.length) return;
    event.preventDefault();
    const position = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
    if (position !== undefined) editor.commands.setTextSelection(position);
    files.forEach((file) => beginUpload(file));
  }, [beginUpload, editor]);

  if (!editor) return <div className="idea-editor-loading">편집기를 준비하고 있습니다.</div>;

  const count = imageCount(editor.getJSON());
  const inTable = editor.isActive("table");

  return (
    <ImageContext.Provider value={contextValue}>
      <section className="idea-rich-editor" aria-label="자유 상세 편집기">
        <div className="idea-editor-toolbar" role="toolbar" aria-label="글 서식 도구">
          <label className="idea-editor-block-select">
            <span className="sr-only">문단 스타일</span>
            <select
              aria-label="문단 스타일"
              value={editor.isActive("heading", { level: 1 }) ? "h1" : editor.isActive("heading", { level: 2 }) ? "h2" : "p"}
              onChange={(event) => {
                const style = event.target.value;
                if (style === "h1") editor.chain().focus().setHeading({ level: 1 }).run();
                else if (style === "h2") editor.chain().focus().setHeading({ level: 2 }).run();
                else editor.chain().focus().setParagraph().run();
              }}
            >
              <option value="h1">제목</option>
              <option value="h2">소제목</option>
              <option value="p">본문</option>
            </select>
          </label>
          <span className="idea-editor-divider" />
          <ToolButton label="굵게" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}><Bold /></ToolButton>
          <ToolButton label="기울임" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic /></ToolButton>
          <ToolButton label="글머리 기호 목록" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}><List /></ToolButton>
          <ToolButton label="번호 목록" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered /></ToolButton>
          <ToolButton label="인용문" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()}><Quote /></ToolButton>
          <ToolButton label="링크" active={editor.isActive("link")} onClick={chooseLink}><LinkIcon /></ToolButton>
          <span className="idea-editor-divider" />
          <ToolButton label="이미지 추가" disabled={count >= maxIdeaImages} onClick={() => { replaceIdRef.current = null; inputRef.current?.click(); }}><ImagePlus /></ToolButton>
          <ToolButton label="표 추가" onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 /></ToolButton>
          <span className="idea-editor-divider" />
          <ToolButton label="실행 취소" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}><Undo2 /></ToolButton>
          <ToolButton label="다시 실행" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}><Redo2 /></ToolButton>
        </div>

        {inTable ? (
          <div className="idea-editor-table-toolbar" role="toolbar" aria-label="표 편집 도구">
            <button type="button" onClick={() => editor.chain().focus().addColumnBefore().run()}>왼쪽 열 추가</button>
            <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()}>오른쪽 열 추가</button>
            <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()}>열 삭제</button>
            <button type="button" onClick={() => editor.chain().focus().addRowBefore().run()}>위 행 추가</button>
            <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()}>아래 행 추가</button>
            <button type="button" onClick={() => editor.chain().focus().deleteRow().run()}>행 삭제</button>
            <button type="button" className="is-danger" onClick={() => editor.chain().focus().deleteTable().run()}>표 삭제</button>
          </div>
        ) : null}

        <div className="idea-editor-canvas" onPaste={handlePaste} onDrop={handleDrop}>
          <EditorContent editor={editor} />
        </div>

        <div className="idea-editor-footer">
          <p>이미지를 원하는 위치에 끌어놓거나 붙여넣을 수 있습니다. JPG·PNG·WebP, 장당 4MB, 최대 {maxIdeaImages}장</p>
          <span>{count} / {maxIdeaImages}장</span>
        </div>
        {message ? <p className="idea-editor-message" role="alert">{message}</p> : null}
        <input
          ref={inputRef}
          className="idea-editor-file-input"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="본문 이미지 선택"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) beginUpload(file, replaceIdRef.current);
            replaceIdRef.current = null;
            event.target.value = "";
          }}
        />
      </section>
    </ImageContext.Provider>
  );
}
