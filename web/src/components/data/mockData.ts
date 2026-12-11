import type { ArScaleProfile } from "@/lib/arModelSizing";

// Mock data for the application

export interface Property {
  id: string;
  name: string;
  location: string;
  coordinates: {
    lat: number;
    lng: number;
  };
  price: number;
  type: string;
  status: 'Available' | 'Reserved' | 'Sold';
  description: string;
  image: string;
  features: string[];
  modelUrl?: string;
  glbUrl?: string;
  arModelUrl?: string;
  /**
   * The reduced, public 3D model, written by `scripts/build-model-previews.js`.
   *
   * Anonymous visitors are served this instead of the full model -- see `src/lib/modelPreview.ts`,
   * which also states plainly what that does and does not protect. Android ignores this field and
   * keeps using the full model for AR.
   */
  previewModelUrl?: string;
  /**
   * When the document was created, as epoch milliseconds. Mapped on READ by `fetchProperties()`
   * from the doc's `createdAt` (a Timestamp, Date or ISO string) and `undefined` when it has none.
   * Read-only: it is not a Firestore field of this name and no write path sends it back. The
   * homepage grid ranks by it (`src/lib/featuredProperties.ts`).
   */
  createdAtMs?: number;
  stories?: number;
  arModels?: Record<string, { url: string; label?: string; scaleProfile?: ArScaleProfile }>;
  mapAddress?: string;
  googleMapsUrl?: string;
  mapInput?: string;
  // Extended detail fields
  images?: string[];
  floorArea?: number;
  lotArea?: number;
  /** Default-rate land totals remain visibly indicative. */
  priceBasis?: 'lot-area-estimate' | 'parcel-rate';
  bedrooms?: number;
  bathrooms?: number;
  parkingSlots?: number;
  completionYear?: string;
  developer?: string;
  videoUrl?: string;
  nearbyPlaces?: Array<{ name: string; type: string; distance: string }>;
  paymentScheme?: string;
  tags?: string[];
}

export interface Client {
  id: string;
  name: string;
  email: string;
  phone: string;
  balance: number;
  status: 'Active' | 'Archived';
  joinDate: string;
}

export interface Appointment {
  id: string;
  clientName: string;
  clientEmail: string;
  propertyId: string;
  propertyName: string;
  date: string;
  time: string;
  status: 'Pending' | 'Confirmed' | 'Completed' | 'Cancelled';
  type:
    | 'Payment/Balance Consultation'
    | 'Residential Consultation'
    | 'Industrial Consultation'
    | 'Commercial Consultation'
    | 'Venues & Events Consultation'
    | 'Viewing'
    | 'Consultation'
    | 'Documentation';
}

export interface Inquiry {
  id: string;
  clientName: string;
  clientEmail: string;
  propertyId: string;
  propertyName: string;
  message: string;
  date: string;
  status: 'New' | 'In Progress' | 'Resolved';
  department?: 'broker' | 'accountant' | 'marketing';
}

export const mockProperties: Property[] = [
  {
    id: '1',
    name: 'Skyline Residences',
    location: 'Makati City',
    coordinates: {
      lat: 14.5551,
      lng: 121.0169
    },
    price: 8500000,
    type: 'Condominium',
    status: 'Available',
    description: 'Luxury high-rise living with stunning city views',
    image: 'https://images.unsplash.com/photo-1748440290941-84b6600b2373?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxtb2Rlcm4lMjByZWFsJTIwZXN0YXRlJTIwYnVpbGRpbmd8ZW58MXx8fHwxNzU2OTgwNTM4fDA&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral',
    features: ['2 Bedrooms', '2 Bathrooms', 'Parking', 'Gym', 'Swimming Pool']
  },
  {
    id: '2',
    name: 'Garden Villas',
    location: 'Quezon City',
    coordinates: {
      lat: 14.6599,
      lng: 121.0245
    },
    price: 12000000,
    type: 'Townhouse',
    status: 'Available',
    description: 'Spacious family homes with private gardens',
    image: 'https://images.unsplash.com/photo-1647025980693-04e6b24a6d78?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxsdXh1cnklMjBwcm9wZXJ0eSUyMGRldmVsb3BtZW50fGVufDF8fHx8MTc1NzA1MTg0Nnww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral',
    features: ['3 Bedrooms', '3 Bathrooms', 'Garden', 'Garage', 'Security']
  },
  {
    id: '3',
    name: 'Metro Heights',
    location: 'Pasig City',
    coordinates: {
      lat: 14.5643,
      lng: 121.0151
    },
    price: 6800000,
    type: 'Condominium',
    status: 'Reserved',
    description: 'Modern urban living near business districts',
    image: 'https://images.unsplash.com/photo-1728496120856-b2e920dc6f05?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHxyZXNpZGVudGlhbCUyMGNvbmRvbWluaXVtfGVufDF8fHx8MTc1NzA1MTg0OXww&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral',
    features: ['1 Bedroom', '1 Bathroom', 'Balcony', 'Amenities', 'Transport Hub']
  }
];

export const mockClients: Client[] = [
  {
    id: '1',
    name: 'Maria Santos',
    email: 'maria.santos@email.com',
    phone: '+63 917 123 4567',
    balance: 2500000,
    status: 'Active',
    joinDate: '2024-01-15'
  },
  {
    id: '2',
    name: 'Juan Dela Cruz',
    email: 'juan.delacruz@email.com',
    phone: '+63 918 234 5678',
    balance: 1800000,
    status: 'Active',
    joinDate: '2024-02-20'
  },
  {
    id: '3',
    name: 'Anna Garcia',
    email: 'anna.garcia@email.com',
    phone: '+63 919 345 6789',
    balance: 3200000,
    status: 'Archived',
    joinDate: '2023-12-10'
  }
];

export const mockAppointments: Appointment[] = [
  {
    id: '1',
    clientName: 'Maria Santos',
    clientEmail: 'maria.santos@email.com',
    propertyId: '1',
    propertyName: 'Skyline Residences',
    date: '2024-09-10',
    time: '14:00',
    status: 'Pending',
    type: 'Viewing'
  },
  {
    id: '2',
    clientName: 'Juan Dela Cruz',
    clientEmail: 'juan.delacruz@email.com',
    propertyId: '2',
    propertyName: 'Garden Villas',
    date: '2024-09-12',
    time: '10:00',
    status: 'Confirmed',
    type: 'Consultation'
  }
];

export const mockInquiries: Inquiry[] = [
  {
    id: '1',
    clientName: 'Maria Santos',
    clientEmail: 'maria.santos@email.com',
    propertyId: '1',
    propertyName: 'Skyline Residences',
    message: 'I would like to know more about the payment terms and financing options available.',
    date: '2024-09-05',
    status: 'New'
  },
  {
    id: '2',
    clientName: 'Anna Garcia',
    clientEmail: 'anna.garcia@email.com',
    propertyId: '3',
    propertyName: 'Metro Heights',
    message: 'Can I schedule a viewing for this weekend? I am available on Saturday morning.',
    date: '2024-09-04',
    status: 'In Progress'
  }
];
