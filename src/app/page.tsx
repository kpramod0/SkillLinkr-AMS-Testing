import { redirect } from "next/navigation";
import { cookies } from "next/headers";

export default async function Home() {
  const cookieStore = await cookies();
  const adminCookie = cookieStore.get("ams_admin_session") || cookieStore.get("ams_academic_session");

  if (adminCookie?.value) {
    try {
      let rawVal = adminCookie.value;
      try { rawVal = decodeURIComponent(rawVal); } catch {}
      const parsed = JSON.parse(rawVal);
      if (parsed.role === "SUPER_ADMIN" || parsed.roles?.includes("SUPER_ADMIN")) {
        redirect("/control-plane");
      }
      if (parsed.role === "INSTITUTION_ADMIN" || parsed.user_type === "admin") {
        redirect("/tenant");
      }
    } catch {}
  }

  redirect("/control-plane");
}
