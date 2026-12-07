export interface KnownCollege {
  name: string;
  code?: string;
  city: string;
  state: string;
  domain: string;
}

export const KNOWN_COLLEGES: KnownCollege[] = [
  { name: "IIT Bombay", code: "IITB", city: "Mumbai", state: "Maharashtra", domain: "iitb.ac.in" },
  { name: "IIT Delhi", code: "IITD", city: "New Delhi", state: "Delhi", domain: "iitd.ac.in" },
  { name: "IIT Madras", code: "IITM", city: "Chennai", state: "Tamil Nadu", domain: "iitm.ac.in" },
  { name: "IIT Kanpur", code: "IITK", city: "Kanpur", state: "Uttar Pradesh", domain: "iitk.ac.in" },
  { name: "IIT Kharagpur", code: "IITKGP", city: "Kharagpur", state: "West Bengal", domain: "iitkgp.ac.in" },
  { name: "IIT Roorkee", code: "IITR", city: "Roorkee", state: "Uttarakhand", domain: "iitr.ac.in" },
  { name: "IIT Guwahati", code: "IITG", city: "Guwahati", state: "Assam", domain: "iitg.ac.in" },
  { name: "IIT Hyderabad", code: "IITH", city: "Hyderabad", state: "Telangana", domain: "iith.ac.in" },
  { name: "IIT BHU", code: "IITBHU", city: "Varanasi", state: "Uttar Pradesh", domain: "iitbhu.ac.in" },
  { name: "IIT Indore", code: "IITI", city: "Indore", state: "Madhya Pradesh", domain: "iiti.ac.in" },
  { name: "NIT Trichy", code: "NITT", city: "Tiruchirappalli", state: "Tamil Nadu", domain: "nitt.edu" },
  { name: "NIT Surathkal", code: "NITK", city: "Mangalore", state: "Karnataka", domain: "nitk.edu.in" },
  { name: "NIT Warangal", code: "NITW", city: "Warangal", state: "Telangana", domain: "nitw.ac.in" },
  { name: "NIT Calicut", code: "NITC", city: "Kozhikode", state: "Kerala", domain: "nitc.ac.in" },
  { name: "NIT Rourkela", code: "NITRKL", city: "Rourkela", state: "Odisha", domain: "nitrkl.ac.in" },
  { name: "NIT Patna", code: "NITP", city: "Patna", state: "Bihar", domain: "nitp.ac.in" },
  { name: "NIT Durgapur", code: "NITDGP", city: "Durgapur", state: "West Bengal", domain: "nitdgp.ac.in" },
  { name: "NIT Silchar", code: "NITS", city: "Silchar", state: "Assam", domain: "nits.ac.in" },
  { name: "IIIT Hyderabad", code: "IIITH", city: "Hyderabad", state: "Telangana", domain: "iiit.ac.in" },
  { name: "IIIT Bangalore", code: "IIITB", city: "Bangalore", state: "Karnataka", domain: "iiitb.ac.in" },
  { name: "IIIT Delhi", code: "IIITD", city: "Delhi", state: "Delhi", domain: "iiitd.ac.in" },
  { name: "IIIT Allahabad", code: "IIITA", city: "Prayagraj", state: "Uttar Pradesh", domain: "iiita.ac.in" },
  { name: "BITS Pilani", code: "BITS", city: "Pilani", state: "Rajasthan", domain: "pilani.bits-pilani.ac.in" },
  { name: "BITS Goa", code: "BITS-GOA", city: "Goa", state: "Goa", domain: "goa.bits-pilani.ac.in" },
  { name: "BITS Hyderabad", code: "BITS-HYD", city: "Hyderabad", state: "Telangana", domain: "hyderabad.bits-pilani.ac.in" },
  { name: "VIT Vellore", code: "VIT", city: "Vellore", state: "Tamil Nadu", domain: "vitstudent.ac.in" },
  { name: "SRM Institute", code: "SRM", city: "Chennai", state: "Tamil Nadu", domain: "srmist.edu.in" },
  { name: "Manipal Institute", code: "MAHE", city: "Manipal", state: "Karnataka", domain: "learner.manipal.edu" },
  { name: "Kalinga Institute of Industrial Technology", code: "KIIT", city: "Bhubaneswar", state: "Odisha", domain: "kiit.ac.in" },
  { name: "DTU", code: "DTU", city: "Delhi", state: "Delhi", domain: "dtu.ac.in" },
  { name: "NSUT", code: "NSUT", city: "Delhi", state: "Delhi", domain: "nsut.ac.in" },
  { name: "Jadavpur University", code: "JU", city: "Kolkata", state: "West Bengal", domain: "jadavpuruniversity.in" },
  { name: "Anna University", code: "AU", city: "Chennai", state: "Tamil Nadu", domain: "annauniv.edu" },
  { name: "COEP", code: "COEP", city: "Pune", state: "Maharashtra", domain: "coep.ac.in" },
  { name: "RV College of Engineering", code: "RVCE", city: "Bangalore", state: "Karnataka", domain: "rvce.edu.in" },
  { name: "BMS College of Engineering", code: "BMSCE", city: "Bangalore", state: "Karnataka", domain: "bmsce.ac.in" },
  { name: "MS Ramaiah Institute", code: "MSRIT", city: "Bangalore", state: "Karnataka", domain: "msrit.edu" },
  { name: "PES University", code: "PES", city: "Bangalore", state: "Karnataka", domain: "pes.edu" },
  { name: "Dayananda Sagar College", code: "DSCE", city: "Bangalore", state: "Karnataka", domain: "dayanandasagar.edu" },
  { name: "Thapar Institute", code: "TIET", city: "Patiala", state: "Punjab", domain: "thapar.edu" },
  { name: "Amrita University", code: "AMRITA", city: "Coimbatore", state: "Tamil Nadu", domain: "amrita.edu" },
  { name: "Shiv Nadar University", code: "SNU", city: "Greater Noida", state: "Uttar Pradesh", domain: "snu.edu.in" },
  { name: "DAIICT", code: "DAIICT", city: "Gandhinagar", state: "Gujarat", domain: "daiict.ac.in" },
  { name: "Nirma University", code: "NIRMA", city: "Ahmedabad", state: "Gujarat", domain: "nirmauni.ac.in" },
  { name: "VJTI Mumbai", code: "VJTI", city: "Mumbai", state: "Maharashtra", domain: "vjti.ac.in" },
  { name: "BIT Mesra", code: "BITM", city: "Ranchi", state: "Jharkhand", domain: "bitmesra.ac.in" },
  { name: "IIIT Ranchi", code: "IIITR", city: "Ranchi", state: "Jharkhand", domain: "iiitranchi.ac.in" },
  { name: "Amity University", code: "AMITY", city: "Noida", state: "Uttar Pradesh", domain: "amity.edu" },
  { name: "LPU", code: "LPU", city: "Phagwara", state: "Punjab", domain: "lpu.in" },
  { name: "Chandigarh University", code: "CU", city: "Mohali", state: "Punjab", domain: "cumail.in" },
  { name: "UPES", code: "UPES", city: "Dehradun", state: "Uttarakhand", domain: "ddn.upes.ac.in" },
  { name: "IIT Bhubaneswar", code: "IITBBS", city: "Bhubaneswar", state: "Odisha", domain: "iitbbs.ac.in" },
  { name: "NIT Bhopal", code: "MANIT", city: "Bhopal", state: "Madhya Pradesh", domain: "manit.ac.in" },
  { name: "NIT Jaipur", code: "MNIT", city: "Jaipur", state: "Rajasthan", domain: "mnit.ac.in" },
  { name: "NIT Allahabad", code: "MNNIT", city: "Prayagraj", state: "Uttar Pradesh", domain: "mnnit.ac.in" },
  { name: "NIT Kurukshetra", code: "NITKKR", city: "Kurukshetra", state: "Haryana", domain: "nitkkr.ac.in" },
  { name: "NIT Jamshedpur", code: "NITJSR", city: "Jamshedpur", state: "Jharkhand", domain: "nitjsr.ac.in" },
  { name: "IIIT Lucknow", code: "IIITL", city: "Lucknow", state: "Uttar Pradesh", domain: "iiitl.ac.in" },
  { name: "IIIT Pune", code: "IIITP", city: "Pune", state: "Maharashtra", domain: "iiitp.ac.in" },
  { name: "Punjab Engineering College", code: "PEC", city: "Chandigarh", state: "Chandigarh", domain: "pec.ac.in" },
  { name: "ITER SOA", code: "ITER", city: "Bhubaneswar", state: "Odisha", domain: "soa.ac.in" },
  { name: "Silicon Institute", code: "SILICON", city: "Bhubaneswar", state: "Odisha", domain: "silicon.ac.in" },
  { name: "CV Raman Global University", code: "CGU", city: "Bhubaneswar", state: "Odisha", domain: "cgu-odisha.ac.in" },
];

export function lookupKnownCollegeByDomain(domain: string): KnownCollege | undefined {
  if (!domain) return undefined;
  const d = domain.toLowerCase().trim();
  return KNOWN_COLLEGES.find(c => c.domain.toLowerCase() === d || d.endsWith("." + c.domain.toLowerCase()));
}

export function lookupKnownCollegeByName(name: string): KnownCollege | undefined {
  if (!name) return undefined;
  const n = name.toLowerCase().trim();
  return KNOWN_COLLEGES.find(c => 
    c.name.toLowerCase() === n ||
    (c.code && c.code.toLowerCase() === n) ||
    c.name.toLowerCase().includes(n) ||
    n.includes(c.name.toLowerCase())
  );
}

