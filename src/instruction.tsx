import React, { useEffect, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { Markdown as MarkdownExtension } from "@tiptap/markdown";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Fragment, Slice } from "@tiptap/pm/model";
import Image from "@tiptap/extension-image";

// Keep image references in the Markdown without loading remote content.
const InlineImage = Image.extend({
  renderHTML({ node }) {
    return [
      "span",
      { class: "md-link", title: node.attrs.src },
      node.attrs.alt || "Image",
    ];
  },
}).configure({ inline: true });

export function Instruction({
  value,
  edit,
}: {
  value: string;
  edit: (value: string) => void;
}) {
  const source = useRef(value);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        link: { openOnClick: false, autolink: false },
        underline: false,
        trailingNode: false,
      }),
      InlineImage,
      TableKit,
      TaskList,
      TaskItem.configure({ nested: true }),
      MarkdownExtension,
    ],
    content: value,
    contentType: "markdown",
    editorProps: {
      attributes: {
        class: "markdown",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Instruction",
      },
      clipboardTextParser(text, context, plain, view): Slice {
        if (plain || context.parent.type.spec.code || !editor?.markdown) {
          return new Slice(Fragment.from(view.state.schema.text(text)), 0, 0);
        }
        const doc = view.state.schema.nodeFromJSON(editor.markdown.parse(text));
        return Slice.maxOpen(doc.content);
      },
    },
    onUpdate({ editor }) {
      source.current = editor.getMarkdown();
      edit(source.current);
    },
  });
  // Only reset the document for changes from outside the editor (e.g. a workspace refresh).
  useEffect(() => {
    if (editor && source.current !== value) {
      source.current = value;
      editor.commands.setContent(value, {
        contentType: "markdown",
        emitUpdate: false,
      });
    }
  }, [value, editor]);
  return (
    <div className="instruction">
      <h2>Instruction</h2>
      <EditorContent editor={editor} />
    </div>
  );
}
