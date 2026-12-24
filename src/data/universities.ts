import { University } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export const LAUNCH_CAMPUS_ID = 'e5b7c844-3c66-41f2-95f3-7033cb21a4f1';

export const DEFAULT_UNIVERSITIES: University[] = [
  {
    id: LAUNCH_CAMPUS_ID,
    name: 'The Co-operative University of Kenya',
    shortCode: 'CUK',
    county: 'Nairobi',
    allowedEmailDomains: ['cuk.ac.ke', 'student.cuk.ac.ke'],
    isActive: true,
  },
  {
    id: 'f1a8e932-4d77-42a1-b8f4-8144dc32b502',
    name: 'University of Nairobi',
    shortCode: 'UON',
    county: 'Nairobi',
    allowedEmailDomains: ['uonbi.ac.ke', 'students.uonbi.ac.ke'],
    isActive: true,
  },
  {
    id: 'a2b9f043-5e88-43b2-c905-9255ed43c613',
    name: 'Kenyatta University',
    shortCode: 'KU',
    county: 'Kiambu',
    allowedEmailDomains: ['ku.ac.ke', 'students.ku.ac.ke'],
    isActive: true,
  },
  {
    id: 'b3ca0154-6f99-44c3-da16-0366fe54d724',
    name: 'Jomo Kenyatta University of Agriculture and Technology',
    shortCode: 'JKUAT',
    county: 'Kiambu',
    allowedEmailDomains: ['jkuat.ac.ke', 'students.jkuat.ac.ke'],
    isActive: true,
  },
  {
    id: 'c4db1265-70aa-45d4-eb27-14770f65e835',
    name: 'Strathmore University',
    shortCode: 'SU',
    county: 'Nairobi',
    allowedEmailDomains: ['strathmore.edu'],
    isActive: true,
  },
  {
    id: 'd5ec2376-81bb-46e5-fc38-25881076f946',
    name: 'Moi University',
    shortCode: 'MU',
    county: 'Uasin Gishu',
    allowedEmailDomains: ['mu.ac.ke'],
    isActive: true,
  },
  {
    id: 'e6fd3487-92cc-47f6-0d49-369921870a57',
    name: 'Egerton University',
    shortCode: 'EU',
    county: 'Nakuru',
    allowedEmailDomains: ['egerton.ac.ke'],
    isActive: true,
  },
  {
    id: 'f70e4598-a3dd-4807-1e5a-47aa32981b68',
    name: 'Technical University of Kenya',
    shortCode: 'TUK',
    county: 'Nairobi',
    allowedEmailDomains: ['tukenya.ac.ke'],
    isActive: true,
  },
  {
    id: '081f56a9-b4ee-4918-2f6b-58bb43a92c79',
    name: 'Maseno University',
    shortCode: 'MSU',
    county: 'Kisumu',
    allowedEmailDomains: ['maseno.ac.ke'],
    isActive: true,
  },
  {
    id: '192067ba-c5ff-4a29-307c-69cc54ba3d8a',
    name: 'United States International University Africa',
    shortCode: 'USIU',
    county: 'Nairobi',
    allowedEmailDomains: ['usiu.ac.ke'],
    isActive: true,
  },
  {
    id: '2a3178cb-d600-4b3a-418d-7add65cb4e9b',
    name: 'Daystar University',
    shortCode: 'DU',
    county: 'Machakos',
    allowedEmailDomains: ['daystar.ac.ke'],
    isActive: true,
  },
  {
    id: '3b4289dc-e711-4c4b-529e-8bee76dc5fac',
    name: 'Machakos University',
    shortCode: 'MKU_MACH',
    county: 'Machakos',
    allowedEmailDomains: ['mksu.ac.ke'],
    isActive: true,
  },
  {
    id: '4c539aed-f822-4d5c-63af-9cff87ed60bd',
    name: 'Mount Kenya University',
    shortCode: 'MKU',
    county: 'Kiambu',
    allowedEmailDomains: ['mku.ac.ke'],
    isActive: true,
  },
  {
    id: '5d64abfe-0933-4e6d-74b0-ad0098fe71ce',
    name: 'Dedan Kimathi University of Technology',
    shortCode: 'DeKUT',
    county: 'Nyeri',
    allowedEmailDomains: ['dkut.ac.ke'],
    isActive: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Other / Non-Student (Public Community)',
    shortCode: 'PUBLIC',
    county: 'All Regions',
    allowedEmailDomains: [],
    isActive: true,
  },
];

const PUBLIC_COMMUNITY_ENTRY = DEFAULT_UNIVERSITIES[DEFAULT_UNIVERSITIES.length - 1];

export async function fetchUniversities(): Promise<University[]> {
  if (!isSupabaseConfigured) {
    return DEFAULT_UNIVERSITIES;
  }

  try {
    const { data, error } = await supabase
      .from('universities')
      .select('id, name, short_code, county, allowed_email_domains, is_active')
      .eq('is_active', true)
      .order('name');

    if (error) throw error;

    const list: University[] = (data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      shortCode: row.short_code,
      county: row.county,
      allowedEmailDomains: row.allowed_email_domains ?? [],
      isActive: row.is_active,
    }));

    const hasPublic = list.some(
      (u) => u.shortCode.toUpperCase() === 'PUBLIC' || u.id === PUBLIC_COMMUNITY_ENTRY.id
    );
    if (!hasPublic) {
      list.push(PUBLIC_COMMUNITY_ENTRY);
    }
    return list;
  } catch (err) {
    console.warn('Failed to load universities:', err);
    return [PUBLIC_COMMUNITY_ENTRY];
  }
}
