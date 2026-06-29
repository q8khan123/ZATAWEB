import { Separator } from "react-resizable-panels";

export function ResizeHandle({ className = "", direction = "horizontal" }: { className?: string, direction?: "horizontal" | "vertical" }) {
  return (
    <Separator
      className={`relative flex-none transition-colors data-[resize-handle-active]:bg-accent-info/50 hover:bg-accent-info/30 ${
        direction === "horizontal"
          ? "w-2 -mx-1 cursor-col-resize flex flex-col justify-center items-center"
          : "h-2 -my-1 cursor-row-resize flex flex-row justify-center items-center"
      } ${className}`}
    >
      <div className={`rounded-full bg-base-600/50 ${direction === "horizontal" ? "w-1 h-6" : "h-1 w-6"}`} />
    </Separator>
  );
}
