import { SchedulePage } from "@/features/scheduling";

export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string | string[]; template?: string | string[] }> }) {
  const { date, template } = await searchParams;
  return <SchedulePage key={typeof template === "string" ? template : undefined}
    initialDate={typeof date === "string" ? date : undefined}
    initialTemplate={typeof template === "string" ? template : undefined} />;
}
