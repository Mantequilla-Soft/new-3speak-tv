import React, { useMemo, useState, useEffect } from "react";
import { getPostBodyRenderer } from '../../lib/hiveRenderer';
import "./EditorPreview.scss";
import { useTranslation } from "react-i18next";
import RawHtml from '../common/RawHtml';

const EditorPreview = ({ content }) => {
  const { t } = useTranslation();
  const [renderedContent, setRenderedContent] = useState("");

  useEffect(() => {
    if (!content) {
      setRenderedContent("");
      return;
    }
    
    getPostBodyRenderer().then(render => {
      try {
        setRenderedContent(render(content));
      } catch (error) {
        console.error("Error rendering content:", error);
        setRenderedContent(`<p>${t("editor.preview.renderError")}</p>`);
      }
    });
  }, [content, t]);

  return (
    <div className="editor-preview">
      <RawHtml
        className="preview-content markdown-view"
        html={renderedContent}
      />
    </div>
  );
};

export default EditorPreview;

