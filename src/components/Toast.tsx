interface ToastProps {
  isVisible: boolean;
  message: string;
}

export function Toast({ isVisible, message }: ToastProps) {
  if (!isVisible || !message) return null;
  return (
    <div className="fixed inset-x-0 top-4 z-50 flex justify-center">
      <div className="flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-lg">
        <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-[10px]">
          ✓
        </span>
        <span>{message}</span>
      </div>
    </div>
  );
}
