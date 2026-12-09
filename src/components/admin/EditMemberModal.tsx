'use client';

import { useEffect, useState } from 'react';
import { CustomSelect, type SelectOption } from '@/components/ui/CustomSelect';
import type { Member, MemberStatus, MemberUpdate } from '@/types/member';
import styles from './AdminDashboard.module.css';

const GENDER_OPTIONS: SelectOption[] = [
  { value: 'Male', label: 'Male' },
  { value: 'Female', label: 'Female' },
  { value: 'Other', label: 'Other' },
];

const STATUS_OPTIONS: SelectOption[] = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

interface EditMemberModalProps {
  member: Member | null;
  onClose: () => void;
  onSave: (id: string, updates: MemberUpdate) => Promise<void>;
}

export function EditMemberModal({ member, onClose, onSave }: EditMemberModalProps) {
  const [fullName, setFullName] = useState(member?.full_name || '');
  const [gender, setGender] = useState(member?.gender || 'Male');
  const [age, setAge] = useState(member?.age ? String(member.age) : '');
  const [mobile, setMobile] = useState(member?.mobile_number || '');
  const [email, setEmail] = useState(member?.email || '');
  const [relation, setRelation] = useState(member?.relation || '');
  const [status, setStatus] = useState<MemberStatus>(member?.status || 'active');
  const [address, setAddress] = useState(member?.address || '');
  const [hospitalName, setHospitalName] = useState(member?.hospital_name || '');
  const [doctorName, setDoctorName] = useState(member?.doctor_name || '');
  const [anyQuery, setAnyQuery] = useState(member?.any_query || '');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!member) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [member, saving, onClose]);

  if (!member) return null;

  const handleSave = async () => {
    const trimmedName = fullName.trim();
    const trimmedMobile = mobile.trim();
    const trimmedEmail = email.trim();
    const trimmedAddress = address.trim();
    const parsedAge = age.trim() ? Number(age.trim()) : null;

    if (trimmedName.length < 2) {
      setFormError('Full name must be at least 2 characters.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(trimmedMobile)) {
      setFormError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (parsedAge !== null && (!Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 120)) {
      setFormError('Age must be between 1 and 120.');
      return;
    }
    if (trimmedAddress.length < 5) {
      setFormError('Please enter a valid address.');
      return;
    }

    setFormError(null);
    setSaving(true);
    try {
      await onSave(member.id, {
        full_name: trimmedName,
        gender,
        age: parsedAge,
        mobile_number: trimmedMobile,
        email: trimmedEmail,
        relation: relation.trim(),
        status,
        address: trimmedAddress,
        hospital_name: hospitalName.trim() || null,
        doctor_name: doctorName.trim() || null,
        any_query: anyQuery.trim() || null,
        updated_at: new Date().toISOString(),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={styles.modalOverlay}
      role="dialog"
      aria-modal="true"
      aria-label="Edit Member"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <h3>✏️ Edit Member</h3>
        <div className={styles.formGrid}>
          <div className={styles.full}>
            <label>Full Name</label>
            <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div>
            <label htmlFor="editGender">Gender</label>
            <CustomSelect
              id="editGender"
              value={gender}
              options={GENDER_OPTIONS}
              onChange={setGender}
            />
          </div>
          <div>
            <label>Age</label>
            <input
              type="number"
              min={1}
              max={120}
              value={age}
              onChange={(e) => setAge(e.target.value)}
            />
          </div>
          <div>
            <label>Mobile</label>
            <input type="text" value={mobile} onChange={(e) => setMobile(e.target.value)} />
          </div>
          <div>
            <label>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label>Relation</label>
            <input type="text" value={relation} onChange={(e) => setRelation(e.target.value)} />
          </div>
          <div>
            <label htmlFor="editStatus">Status</label>
            <CustomSelect
              id="editStatus"
              value={status}
              options={STATUS_OPTIONS}
              onChange={(val) => setStatus(val as MemberStatus)}
            />
          </div>
          <div className={styles.full}>
            <label>Address</label>
            <textarea value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div>
            <label>Hospital Name (optional)</label>
            <input
              type="text"
              maxLength={150}
              value={hospitalName}
              onChange={(e) => setHospitalName(e.target.value)}
            />
          </div>
          <div>
            <label>Doctor Name (optional)</label>
            <input
              type="text"
              maxLength={150}
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
            />
          </div>
          <div className={styles.full}>
            <label>Any Query / Notes</label>
            <textarea maxLength={500} value={anyQuery} onChange={(e) => setAnyQuery(e.target.value)} />
          </div>
        </div>
        {formError && (
          <div className={styles.loginError} role="alert" style={{ marginTop: 12 }}>
            {formError}
          </div>
        )}
        <div className={styles.modalActions}>
          <button type="button" className={styles.btnCancel} disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.btnSave}
            disabled={saving}
            onClick={handleSave}
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}
