import { z } from 'zod';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const ALLOWED_PAYMENT_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

export const step1Schema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, 'Full name is required.')
    .min(3, 'Name must be at least 3 characters.'),
  gender: z.string().min(1, 'Please select your gender.'),
  age: z
    .number({ message: 'Please enter a valid age (1–120).' })
    .int('Please enter a valid age (1–120).')
    .min(1, 'Please enter a valid age (1–120).')
    .max(120, 'Please enter a valid age (1–120).'),
  relation: z.string().min(1, 'Please select your relation.'),
  mobile: z
    .string()
    .trim()
    .min(1, 'Mobile number is required.')
    .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number.'),
  email: z
    .string()
    .trim()
    .min(1, 'Email address is required.')
    .email('Enter a valid email address.'),
  address: z
    .string()
    .trim()
    .min(1, 'Address is required.')
    .min(10, 'Please enter your complete address.'),
  anyQuery: z.string().trim().optional(),
  aadharPhoto: z
    .custom<File | null | undefined>()
    .refine((file) => !file || file.size <= MAX_FILE_SIZE, 'Aadhaar photo must be under 10MB.')
    .refine(
      (file) => !file || ALLOWED_IMAGE_TYPES.includes(file.type),
      'Only JPG, PNG, or WebP images are allowed.'
    )
    .optional()
    .nullable(),
  selfiePhoto: z
    .custom<File | null | undefined>((file) => file instanceof File, 'Passport photo is required.')
    .refine((file) => !file || file.size <= MAX_FILE_SIZE, 'Passport photo must be under 10MB.')
    .refine(
      (file) => !file || ALLOWED_IMAGE_TYPES.includes(file.type),
      'Only JPG, PNG, or WebP images are allowed.'
    ),
});

export const step2Schema = z.object({
  paymentScreenshot: z
    .custom<File | null | undefined>(
      (file) => file instanceof File,
      'Payment screenshot is required.'
    )
    .refine((file) => !file || file.size <= MAX_FILE_SIZE, 'Payment proof must be under 10MB.')
    .refine(
      (file) => !file || ALLOWED_PAYMENT_TYPES.includes(file.type),
      'Only JPG, JPEG, PNG, or PDF files are allowed.'
    ),
  paymentConfirmed: z
    .boolean()
    .refine(
      (val) => val === true,
      'Please confirm that you have completed the ₹200 payment and uploaded the screenshot.'
    ),
});

export const registrationSchema = step1Schema.merge(step2Schema).extend({
  consent: z
    .boolean()
    .refine(
      (val) => val === true,
      'You must confirm the accuracy of your information and agree to the terms.'
    ),
});

export type RegistrationFormValues = z.infer<typeof registrationSchema>;
