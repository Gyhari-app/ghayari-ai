import Image from "next/image";

/** Logo and name used in every page header. */
export function SiteLogo() {
  return <><Image src="/zehab-logo.png" alt="" width={42} height={27} className="gh-brand-logo" unoptimized /><b>زهاب</b></>;
}
