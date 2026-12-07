import fs from 'fs';
import path from 'path';

export interface DevAccountRecord {
    email: string;
    role: string;
    tempPassword?: string | null;
    permanentPassword?: string | null;
    must_change_password: boolean;
    created_at?: string;
    full_name?: string;
    first_name?: string;
    last_name?: string;
    department?: string;
    designation?: string;
    status?: string;
    onboarding_completed: boolean;
    account_origin: 'self' | 'ams' | 'admin';
    faculty_verifications?: Array<{ status: string; review_reason?: string }>;
}

export interface DevStoreData {
    accounts: Record<string, DevAccountRecord>;
    profiles: Record<string, any>;
    knownAuthAccounts: string[];
    ams: Record<string, any[]>;
}

function getStoreFilePath(): string {
    const candidates = [
        path.resolve(process.cwd(), '.skilllinkr_dev_store.json'),
        path.resolve(process.cwd(), '..', '.skilllinkr_dev_store.json'),
        process.env.DEV_STORE_PATH || path.join(process.cwd(), '.skilllinkr_dev_store.json')
    ];
    for (const c of candidates) {
        if (fs.existsSync(c)) return c;
    }
    return candidates[0];
}

const DEFAULT_STORE: DevStoreData = {
    accounts: {
        '2222@kiit.ac.in': {
            email: '2222@kiit.ac.in',
            role: 'student',
            permanentPassword: 'password123',
            must_change_password: false,
            full_name: '2222',
            first_name: '2222',
            last_name: '',
            department: 'Computer Science',
            designation: 'Student',
            onboarding_completed: true,
            account_origin: 'self',
            faculty_verifications: []
        },
        'facc14444@kiit.ac.in': {
            email: 'facc14444@kiit.ac.in',
            role: 'faculty',
            tempPassword: 'InitPassword@2026',
            must_change_password: true,
            full_name: 'Dr. Ananya Rath',
            first_name: 'Dr. Ananya',
            last_name: 'Rath',
            department: 'School of Computer Engineering',
            designation: 'Associate Professor',
            onboarding_completed: false,
            account_origin: 'ams',
            faculty_verifications: [{ status: 'verified', review_reason: 'Auto-verified (Added by AMS)' }]
        },
        'faculty_test1@kiit.ac.in': {
            email: 'faculty_test1@kiit.ac.in',
            role: 'faculty',
            tempPassword: 'InitPassword@2026',
            must_change_password: true,
            full_name: 'Dr. Suresh Mohapatra',
            first_name: 'Dr. Suresh',
            last_name: 'Mohapatra',
            department: 'Computer Science & Engineering',
            designation: 'Professor & Senior Guide',
            onboarding_completed: false,
            account_origin: 'ams',
            faculty_verifications: [{ status: 'verified', review_reason: 'Auto-verified (Added by AMS)' }]
        },
        'student_test1@kiit.ac.in': {
            email: 'student_test1@kiit.ac.in',
            role: 'student',
            permanentPassword: 'password123',
            must_change_password: false,
            full_name: 'Pooja Patnaik',
            first_name: 'Pooja',
            last_name: 'Patnaik',
            department: 'Computer Science & Engineering',
            designation: 'Student',
            onboarding_completed: true,
            account_origin: 'self',
            faculty_verifications: []
        }
    },
    profiles: {},
    knownAuthAccounts: [
        '2222@kiit.ac.in',
        'student_test1@kiit.ac.in',
        'admin@kiit.ac.in',
        'admin@skilllinkr.com',
        'admin@kiit.local'
    ],
    ams: {}
};

export class SharedDevStore {
    private static cache: DevStoreData | null = null;
    private static lastReadTime = 0;
    private static lastMtime = 0;

    static load(): DevStoreData {
        const filePath = getStoreFilePath();
        try {
            if (fs.existsSync(filePath)) {
                const stat = fs.statSync(filePath);
                if (this.cache && stat.mtimeMs <= this.lastMtime && (Date.now() - this.lastReadTime < 100)) {
                    return this.cache;
                }
                const raw = fs.readFileSync(filePath, 'utf8');
                const parsed = JSON.parse(raw);
                this.cache = {
                    accounts: { ...DEFAULT_STORE.accounts, ...(parsed.accounts || {}) },
                    profiles: { ...(parsed.profiles || {}) },
                    knownAuthAccounts: Array.from(new Set([...DEFAULT_STORE.knownAuthAccounts, ...(parsed.knownAuthAccounts || [])])),
                    ams: { ...(parsed.ams || {}) }
                };
                this.lastMtime = stat.mtimeMs;
                this.lastReadTime = Date.now();
            } else {
                this.cache = { ...DEFAULT_STORE };
                this.save(this.cache);
            }
        } catch {
            this.cache = this.cache || { ...DEFAULT_STORE };
        }

        return this.cache;
    }

    static save(data: DevStoreData): void {
        this.cache = data;
        this.lastReadTime = Date.now();
        try {
            const filePath = getStoreFilePath();
            fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
            const stat = fs.statSync(filePath);
            this.lastMtime = stat.mtimeMs;
        } catch (e) {
            console.warn('[SharedDevStore] Failed to write store file:', e);
        }
    }

    static getAccount(email: string): DevAccountRecord | null {
        const norm = (email || '').toLowerCase().trim();
        const store = this.load();
        return store.accounts[norm] || null;
    }

    static setAccount(email: string, patch: Partial<DevAccountRecord>): DevAccountRecord {
        const norm = (email || '').toLowerCase().trim();
        const store = this.load();
        const existing = store.accounts[norm] || {
            email: norm,
            role: 'student',
            must_change_password: true,
            onboarding_completed: false,
            account_origin: 'ams'
        };

        const updated: DevAccountRecord = {
            ...existing,
            ...patch,
            email: norm
        };

        if ((updated.onboarding_completed || updated.account_origin === 'self' || updated.permanentPassword) && patch.must_change_password === undefined) {
            updated.must_change_password = false;
        }

        store.accounts[norm] = updated;

        if (updated.onboarding_completed || updated.permanentPassword) {
            if (!store.knownAuthAccounts.includes(norm)) {
                store.knownAuthAccounts.push(norm);
            }
        }

        this.save(store);
        return updated;
    }

    static getAllAccounts(): DevAccountRecord[] {
        const store = this.load();
        return Object.values(store.accounts);
    }

    static isKnownAuth(email: string): boolean {
        const norm = (email || '').toLowerCase().trim();
        const store = this.load();
        return store.knownAuthAccounts.includes(norm) || (!!store.accounts[norm]?.permanentPassword && !store.accounts[norm]?.must_change_password);
    }

    static addKnownAuth(email: string): void {
        const norm = (email || '').toLowerCase().trim();
        const store = this.load();
        if (!store.knownAuthAccounts.includes(norm)) {
            store.knownAuthAccounts.push(norm);
            this.save(store);
        }
    }

    static getProfile(email: string): any | null {
        const norm = (email || '').toLowerCase().trim();
        const store = this.load();
        return store.profiles[norm] || null;
    }

    static setProfile(email: string, profile: any): void {
        const norm = (email || '').toLowerCase().trim();
        const store = this.load();
        store.profiles[norm] = profile;

        if (store.accounts[norm]) {
            const acc = store.accounts[norm];
            const firstName = profile.personal?.firstName || acc.first_name || norm.split('@')[0];
            const lastName = profile.personal?.lastName || acc.last_name || '';
            acc.first_name = firstName;
            acc.last_name = lastName;
            acc.full_name = [firstName, lastName].filter(Boolean).join(' ').trim() || firstName;
            acc.role = profile.personal?.role || acc.role;
            acc.department = profile.personal?.branch || profile.personal?.department || acc.department;
            acc.designation = profile.personal?.designation || (acc.role === 'faculty' ? 'Faculty Member' : 'Student');
            acc.onboarding_completed = profile.onboardingCompleted ?? true;
        }

        this.save(store);
    }

    static getAmsCollection(name: string): any[] {
        const store = this.load();
        return [...(store.ams?.[name] || [])];
    }

    static setAmsCollection(name: string, records: any[]): void {
        const store = this.load();
        store.ams = store.ams || {};
        store.ams[name] = records;
        this.save(store);
    }
}
