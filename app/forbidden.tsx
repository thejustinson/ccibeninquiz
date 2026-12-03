import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="access-denied">
      <p>CCI BENIN QUIZ · HOST AREA</p>
      <h1>Access restricted</h1>
      <p>This area is only available to verified host accounts.</p>
      <Link href="/">Back to the quiz</Link>
    </main>
  );
}
