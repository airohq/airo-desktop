import React from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";

export const MarkdownText = React.memo(function MarkdownText({
  text,
}: {
  text: string;
}) {
  return (
    <div className="markdown">
      <Markdown
        remarkPlugins={[gfm]}
        skipHtml
        components={{
          img: ({ alt }) => <span>{alt}</span>,
          a: ({ children, href }) => (
            <span className="md-link" title={href}>
              {children}
            </span>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
});
