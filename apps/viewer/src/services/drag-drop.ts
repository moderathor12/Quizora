import { useEffect } from 'react';

type DropHandler = (buffer: ArrayBuffer, fileName: string) => void;
type DragOverHandler = (active: boolean) => void;

export function useDragDropQuizx(onDrop: DropHandler, onDragOver: DragOverHandler) {
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      onDragOver(true);
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      if (!e.relatedTarget) onDragOver(false);
    };
    const onDragOverEvt = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDropEvt = async (e: DragEvent) => {
      e.preventDefault();
      onDragOver(false);
      const file = e.dataTransfer?.files[0];
      if (!file || !file.name.endsWith('.quizx')) return;
      const buf = await file.arrayBuffer();
      onDrop(buf, file.name);
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('dragover', onDragOverEvt);
    window.addEventListener('drop', onDropEvt);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('dragover', onDragOverEvt);
      window.removeEventListener('drop', onDropEvt);
    };
  }, [onDrop, onDragOver]);
}
