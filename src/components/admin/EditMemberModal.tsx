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
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState('Male');
  const [age, setAge] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [relation, setRelation] = useState('');
  const [status, setStatus] = useState<MemberStatus>('active');
  const [address, setAddress] = useState('');
  const [anyQuery, setAnyQuery] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (member) {
      setFullName(member.full_name || '');
      setGender(member.gender || 'Male');
      setAge(member.age ? String(member.age) : '');
      setMobile(member.mobile_number || '');
      setEmail(member.email || '');
      setRelation(member.relation || '');
      setStatus(member.status || 'active');
      setAddress(member.address || '');
      setAnyQuery(member.any_query || '');
    }
  }, [member]);

  if (!member) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(member.id, {
        full_name: fullName.trim(),
        gender,
        age: parseInt(age, 10) || null,
        mobile_number: mobile.trim(),
        email: email.trim(),
        relation: relation.trim(),
        status,
        address: address.trim(),
        any_query: anyQuery.trim() || null,
        updated_at: new Date().toISOString(),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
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
          <div className={styles.full}>
            <label>Any Query / Notes</label>
            <textarea value={anyQuery} onChange={(e) => setAnyQuery(e.target.value)} />
          </div>
        </div>
        <div className={styles.modalActions}>
          <button type="button" className={styles.btnCancel} onClick={onClose}>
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
