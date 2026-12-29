import { redirect } from "next/navigation";

export default function NewRepositoryPage() {
  redirect("/repositories?create=repository");
}
