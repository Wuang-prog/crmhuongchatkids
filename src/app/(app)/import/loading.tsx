import { PageSkeleton } from "@/components/page-skeleton";

export default function Loading() {
  return <PageSkeleton tiles={0} rows={6} filters={false} />;
}
