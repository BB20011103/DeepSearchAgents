import { useEffect, useRef, useState } from 'react';

/**
 * 打字机效果 hook：把最终文本按字符逐步"吐出"，模拟 Agent 实时生成的既视感。
 * content 变化时（比如新的任务结果）会从头重新开始。
 */
export function useTypewriter(content: string, speedMsPerChar = 8): { text: string; done: boolean } {
  const [text, setText] = useState('');
  const indexRef = useRef(0);
  const contentRef = useRef(content);

  useEffect(() => {
    contentRef.current = content;
    indexRef.current = 0;
    setText('');

    if (!content) return;

    // 长文本用更快的整体节奏，避免用户等太久；单帧多吐几个字符
    const chunkSize = Math.max(1, Math.ceil(content.length / 400));
    const timer = setInterval(() => {
      indexRef.current = Math.min(indexRef.current + chunkSize, contentRef.current.length);
      setText(contentRef.current.slice(0, indexRef.current));
      if (indexRef.current >= contentRef.current.length) {
        clearInterval(timer);
      }
    }, speedMsPerChar);

    return () => clearInterval(timer);
  }, [content, speedMsPerChar]);

  return { text, done: text.length === content.length };
}
