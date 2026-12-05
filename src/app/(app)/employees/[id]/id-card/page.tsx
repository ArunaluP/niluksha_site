import { HeartPulse, UserRound } from "lucide-react";
import { notFound } from "next/navigation";
import { employeePhotoUrl } from "@/components/ui";
import { getEmployee } from "@/features/employees/service";
import { logoVersion } from "@/features/settings/service";
import { requirePermission } from "@/lib/dal";
import { NotFoundError } from "@/lib/errors";
import { getSettings } from "@/lib/settings";
import { FormToolbar } from "../form/form-toolbar";

export const metadata = { title: "ID card · CareLink" };

const TEXT = {
  en: { fileNo: "Employee No", branch: "Branch", nic: "NIC" },
  si: { fileNo: "සේවක අංකය", branch: "ශාඛාව", nic: "ජා.හැ. අංකය" },
};

const DESIGNATION_SI: Record<string, string> = {
  Caregiver: "උපස්ථායක",
  Nurse: "හෙද",
  "Branch Manager": "ශාඛා කළමනාකරු",
  "Call Center": "ඇමතුම් මධ්‍යස්ථානය",
  Manager: "කළමනාකරු",
};

/** Sinhala text needs a Sinhala font (Windows: Nirmala UI / Iskoola Pota). */
const SINHALA_FONT = '"Noto Sans Sinhala", "Nirmala UI", "Iskoola Pota", "Sinhala MN", system-ui, sans-serif';

/** Card size (ISO ID-1, upright): 54 × 85.6 mm. Shown 1.9× larger on screen, real size when printed. */
const CSS = `
@media print {
  @page { size: 54mm 85.6mm; margin: 0; }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; height: 85.6mm !important; overflow: hidden !important; }
  .id-card { position: fixed; top: 0; left: 0; }
}
.id-card { width: 54mm; height: 85.6mm; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@media screen { .id-card { zoom: 1.9; } }
`;

/** Employee ID card, front side, ready to print. ?lang=si → Sinhala labels. */
export default async function EmployeeIdCardPage({ params, searchParams }: PageProps<"/employees/[id]/id-card">) {
  const user = await requirePermission("employees.print");
  const id = Number((await params).id);
  const si = (await searchParams).lang === "si";
  const t = TEXT[si ? "si" : "en"];
  if (!Number.isInteger(id) || id <= 0) notFound();
  const e = await getEmployee(id, user, "employees.print").catch((err) => {
    if (err instanceof NotFoundError) notFound();
    throw err;
  });
  const [s, logo] = await Promise.all([getSettings(), logoVersion()]);
  const company = (si ? s.company_name_si?.trim() || s.company_name : s.company_name) || "Care Services";
  const photo = employeePhotoUrl(e);
  const missing = [!photo && "a photo", !e.fileNo && "the Employee No (File No)"].filter(Boolean);
  const blocked = !photo ? "Add a photo first (Edit employee)." : undefined;

  const row = (label: string, value: string | null) => (
    <div className="flex items-baseline justify-between gap-2 border-b border-[#ecebff] py-[0.9mm] last:border-0">
      <span className={si ? "shrink-0 text-[6.4pt] text-[#6b6b8d]" : "shrink-0 text-[5.6pt] uppercase tracking-wide text-[#6b6b8d]"}>{label}</span>
      <span className="truncate text-right text-[7pt] font-semibold text-[#1f1d3d]">{value || "—"}</span>
    </div>
  );

  return (
    <div className="mx-auto max-w-[820px]">
      <style>{CSS}</style>
      <FormToolbar id={e.id} name={e.fullName} lang={si ? "si" : "en"} page="id-card" blocked={blocked} />
      {!blocked && missing.length > 0 && <p className="no-print mb-4 text-center text-sm text-amber-700">Missing {missing.join(" and ")}.</p>}

      <div className="flex justify-center print:block">
        <article
          lang={si ? "si" : "en"}
          style={si ? { fontFamily: SINHALA_FONT } : undefined}
          className="id-card relative flex flex-col overflow-hidden rounded-[3mm] bg-white shadow-[0_20px_60px_-25px_rgba(30,27,75,0.45)] ring-1 ring-[#e3e1fb] print:rounded-none print:shadow-none print:ring-0"
        >
          {/* top: logo + company name */}
          <div className="absolute inset-x-0 top-0 h-[1.6mm] bg-gradient-to-r from-[#6658f5] to-[#8b5cf6]" />
          {/* everything above the bottom band; it gives way first so the band (company + phone) always shows */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <header className="flex flex-col items-center px-[3mm] pt-[3.5mm]">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/settings/logo?v=${logo}`} alt="" className="h-[9mm] max-w-[40mm] object-contain" />
            ) : (
              <span className="flex h-[8mm] w-[8mm] items-center justify-center rounded-[2mm] bg-[#6658f5] text-white">
                <HeartPulse size={16} />
              </span>
            )}
            <div className="mt-[1.2mm] text-center text-[7.5pt] font-bold leading-tight text-[#6658f5]">{company}</div>
          </header>

          {/* photo */}
          {/* the photo shrinks a little if the text needs more room (long names, wider fonts) */}
          <div className="mt-[2mm] flex min-h-[15mm] flex-1 justify-center">
            <div className="aspect-[22/27] h-full max-h-[25mm] overflow-hidden rounded-[2mm] bg-[#ecebff] ring-[0.5mm] ring-[#6658f5]/70">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[#6658f5]/50">
                  <UserRound size={30} />
                </div>
              )}
            </div>
          </div>

          {/* name + position */}
          <div className="mt-[1.8mm] px-[3mm] text-center">
            <div className="line-clamp-2 text-[9pt] font-bold leading-tight text-[#1f1d3d]">{e.fullName}</div>
            <div className={si ? "mt-[0.6mm] text-[7.5pt] font-medium text-[#6658f5]" : "mt-[0.6mm] text-[7pt] font-medium text-[#6658f5]"}>{si ? (DESIGNATION_SI[e.designation] ?? e.designation) : e.designation}</div>
          </div>

          {/* details */}
          <div className="mx-[4mm] mt-[1.5mm]">
            {row(t.fileNo, e.fileNo)}
            {row(t.branch, e.branchName)}
            {row(t.nic, e.nic)}
          </div>

          </div>

          {/* bottom band */}
          <footer className="shrink-0 bg-gradient-to-r from-[#6658f5] to-[#8b5cf6] px-[2.5mm] py-[1.6mm] text-center leading-tight text-white">
            <div className="line-clamp-2 text-[6.3pt] font-semibold">{company}</div>
            {s.company_phone && <div className="mt-[0.4mm] text-[6pt] font-medium">{s.company_phone}</div>}
          </footer>
        </article>
      </div>
    </div>
  );
}
