import { NextRequest, NextResponse } from "next/server";
import { GET as getExpertiseDirectory } from "../route";

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let text = Array.isArray(value) ? value.join("; ") : String(value);
  if (["=", "+", "-", "@", "\t", "\r"].includes(text.charAt(0))) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  const directoryResponse = await getExpertiseDirectory(request);
  if (!directoryResponse.ok) return directoryResponse;
  const { profiles = [] } = await directoryResponse.json();
  const headers = [
    "Name", "Email", "Department", "Designation", "Highest Qualification", "Years Experience",
    "Interested Domains", "Areas of Expertise", "Research Interests", "Skills", "Subjects Taught",
    "Open To", "Bio", "Google Scholar", "ORCID", "ResearchGate", "University Profile", "LinkedIn",
    "Personal Website", "Admin Notes", "Profile Last Updated", "Last Synced",
  ];
  const rows = profiles.map((profile: any) => [
    profile.full_name || [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.email,
    profile.email,
    profile.department,
    profile.designation,
    profile.highest_qualification || profile.qualification,
    profile.years_experience ?? profile.experience,
    profile.interested_domains,
    profile.areas_of_expertise,
    profile.research_interests,
    profile.skills,
    profile.subjects_taught,
    profile.open_to,
    profile.bio,
    profile.google_scholar,
    profile.orcid,
    profile.researchgate,
    profile.university_profile,
    profile.linkedin,
    profile.personal_website,
    profile.admin_notes,
    profile.last_profile_updated_at,
    profile.last_synced_at,
  ].map(csvCell).join(","));
  const csv = `\uFEFF${headers.map(csvCell).join(",")}\r\n${rows.join("\r\n")}`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="faculty_expertise_${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
