import type { User } from "@/types/user";

export type DemoAccountConfig = {
  role: User["role"];
  email: string;
  password: string;
  name: string;
};

export const DEMO_ACCOUNTS: Record<User["role"], DemoAccountConfig> = {
  owner: {
    role: "owner",
    email: "demo+owner@philview.local",
    password: "PhilviewDemoOwner123!",
    name: "Company Owner",
  },
  director: {
    role: "director",
    email: "demo+director@philview.local",
    password: "PhilviewDemoDirector123!",
    name: "Director Admin",
  },
  broker: {
    role: "broker",
    email: "demo+broker@philview.local",
    password: "PhilviewDemoBroker123!",
    name: "John Broker",
  },
  accountant: {
    role: "accountant",
    email: "demo+accountant@philview.local",
    password: "PhilviewDemoAccountant123!",
    name: "Jane Accountant",
  },
  marketing: {
    role: "marketing",
    email: "demo+marketing@philview.local",
    password: "PhilviewDemoMarketing123!",
    name: "Marketing Coordinator",
  },
  client: {
    role: "client",
    email: "demo+client@philview.local",
    password: "PhilviewDemoClient123!",
    name: "Maria Santos",
  },
};

export const getDemoAccountByRole = (role: User["role"]): DemoAccountConfig =>
  DEMO_ACCOUNTS[role];

export const getDemoAccountByEmail = (email?: string | null): DemoAccountConfig | null => {
  if (!email) return null;
  const normalizedEmail = email.trim().toLowerCase();
  const match = Object.values(DEMO_ACCOUNTS).find(
    (account) => account.email.toLowerCase() === normalizedEmail
  );
  return match ?? null;
};
