"use client";

import { useRef, useState } from "react";
import { flattenTree } from "@/lib/fileTree";
import { baseName, type WorkspaceNode } from "@/lib/types";
import { FileIcon, Icon } from "./icons";

interface Props {
  nodes: WorkspaceNode[];
  activeId: string | null;
  onOpen: (node: WorkspaceNode) => void;
  onCreate: (path: string, type: "file" | "folder") => void;
  onRename: (node: WorkspaceNode, newName: string) => void;
  onDelete: (node: WorkspaceNode) => void;
  onUpload: (files: FileList) => void;
  onDownload: (node: WorkspaceNode) => void;
  onExportZip: () => void;
  onReset: () => void;
}

export default function Explorer(props: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState<{ type: "file" | "folder"; parent: string } | null>(null);
  const [draft, setDraft] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const entries = flattenTree(props.nodes, collapsed);

  const toggle = (path: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  const submitCreate = () => {
    if (!creating || !draft.trim()) return setCreating(null);
    const path = creating.parent ? `${creating.parent}/${draft.trim()}` : draft.trim();
    props.onCreate(path, creating.type);
    setCreating(null);
    setDraft("");
  };

  return (
    <>
      <h3>Explorer — Workspace</h3>
      <div className="toolbar">
        <button className="btn small" onClick={() => { setCreating({ type: "file", parent: "" }); setDraft(""); }}><Icon name="new-file" size={14} /> File</button>
        <button className="btn small" onClick={() => { setCreating({ type: "folder", parent: "" }); setDraft(""); }}><Icon name="folder" size={14} /> Folder</button>
        <button className="btn small" onClick={() => fileInput.current?.click()}><Icon name="upload" size={14} /> Upload</button>
        <button className="btn small" onClick={props.onExportZip}><Icon name="zip" size={14} /> ZIP</button>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) props.onUpload(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {creating && (
        <div className="pad row">
          <input
            className="field"
            autoFocus
            placeholder={creating.type === "file" ? "path/to/file.js" : "folder-name"}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitCreate();
              if (e.key === "Escape") setCreating(null);
            }}
          />
          <button className="btn small primary" onClick={submitCreate}>Add</button>
        </div>
      )}
      <div className="scroll">
        {entries.map(({ node, depth }) => (
          <div key={node.id}>
            {renaming === node.id ? (
              <div className="pad row" style={{ paddingLeft: 12 + depth * 14 }}>
                <input
                  className="field"
                  autoFocus
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      props.onRename(node, renameDraft);
                      setRenaming(null);
                    }
                    if (e.key === "Escape") setRenaming(null);
                  }}
                />
              </div>
            ) : (
              <button
                className={`tree-row${props.activeId === node.id ? " active" : ""}`}
                style={{ paddingLeft: 8 + depth * 14 }}
                onClick={() =>
                  node.type === "folder" ? toggle(node.path) : props.onOpen(node)
                }
                title={node.path}
              >
                {node.type === "folder" ? (
                  <>
                    <Icon name={collapsed.has(node.path) ? "chevron-right" : "chevron-down"} size={13} />
                    <FileIcon folder open={!collapsed.has(node.path)} size={16} />
                  </>
                ) : (
                  <>
                    <span style={{ width: 13, flex: "none" }} />
                    <FileIcon path={node.path} size={16} />
                  </>
                )}
                <span className="tree-name">{baseName(node.path)}</span>
                <span className="acts" onClick={(e) => e.stopPropagation()}>
                  {node.type === "folder" && (
                    <span
                      title="New file in folder"
                      onClick={() => { setCreating({ type: "file", parent: node.path }); setDraft(""); }}
                    ><Icon name="plus" size={13} /></span>
                  )}
                  {node.type === "file" && (
                    <span title="Download" onClick={() => props.onDownload(node)}><Icon name="download" size={13} /></span>
                  )}
                  <span
                    title="Rename"
                    onClick={() => { setRenaming(node.id); setRenameDraft(baseName(node.path)); }}
                  ><Icon name="edit" size={13} /></span>
                  <span
                    className="danger"
                    title="Delete"
                    onClick={() => {
                      if (window.confirm(`Delete ${node.path}${node.type === "folder" ? " and everything inside" : ""}?`)) {
                        props.onDelete(node);
                      }
                    }}
                  ><Icon name="trash" size={13} /></span>
                </span>
              </button>
            )}
          </div>
        ))}
        {entries.length === 0 && (
          <div className="empty-state">
            <Icon name="folder-open" size={34} />
            <p>No files yet. Create a file or upload one to get started.</p>
            <button className="btn small primary" onClick={() => { setCreating({ type: "file", parent: "" }); setDraft(""); }}>
              <Icon name="new-file" size={14} /> New file
            </button>
          </div>
        )}
        <div className="pad" style={{ marginTop: "1rem" }}>
          <p className="muted">Auto-save: files are kept in this browser (localStorage).</p>
          <button
            className="btn small"
            onClick={() => {
              if (window.confirm("Reset workspace to the starter project? Current files will be replaced.")) {
                props.onReset();
              }
            }}
          >
            Reset to starter project
          </button>
        </div>
      </div>
    </>
  );
}
