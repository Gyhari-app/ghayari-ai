import { Cog } from "lucide-react";

export function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark"><Cog size={20} aria-hidden="true" /></div>
      <div className="brand-name">GHAYARI<span className="brand-caption">سوق قطع غيار السيارات</span></div>
    </div>
  );
}
