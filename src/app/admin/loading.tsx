export default function AdminLoading() {
  return <div className="card loading" role="status" aria-live="polite">
    <i aria-hidden="true" />
    <span>در حال بازکردن بخش مدیریت…</span>
  </div>;
}
