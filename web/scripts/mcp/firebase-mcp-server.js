/* eslint-disable no-console */
const fs = require("node:fs");
const path = require("node:path");
const { initializeApp, cert, getApps } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { createMcpExpressApp } = require("@modelcontextprotocol/sdk/server/express.js");
const z = require("zod");

const DEFAULT_PORT = 3335;

const resolveServiceAccountPath = () => {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return path.resolve(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  }
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    return path.resolve(process.env.FIREBASE_SERVICE_ACCOUNT);
  }
  return "";
};

const resolveServiceAccountJson = () => {
  const inlineJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (inlineJson) {
    try {
      return JSON.parse(inlineJson);
    } catch (error) {
      console.error("Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON:", error);
      process.exit(1);
    }
  }
  const base64Json = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  if (base64Json) {
    try {
      const decoded = Buffer.from(base64Json, "base64").toString("utf8");
      return JSON.parse(decoded);
    } catch (error) {
      console.error("Failed to parse FIREBASE_SERVICE_ACCOUNT_BASE64:", error);
      process.exit(1);
    }
  }
  return null;
};

const serviceAccountJson = resolveServiceAccountJson();
const serviceAccountPath = resolveServiceAccountPath();

if (!getApps().length) {
  if (serviceAccountJson) {
    initializeApp({
      credential: cert(serviceAccountJson),
    });
  } else if (serviceAccountPath) {
    if (!fs.existsSync(serviceAccountPath)) {
      console.error(`Service account JSON not found at ${serviceAccountPath}`);
      process.exit(1);
    }

    const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"));

    initializeApp({
      credential: cert(serviceAccount),
    });
  } else {
    console.warn(
      "No service account JSON found. Using Application Default Credentials. " +
        "Set GOOGLE_APPLICATION_CREDENTIALS, FIREBASE_SERVICE_ACCOUNT, " +
        "FIREBASE_SERVICE_ACCOUNT_JSON, or FIREBASE_SERVICE_ACCOUNT_BASE64 to use a JSON key."
    );
    initializeApp();
  }
}

const auth = getAuth();
const db = getFirestore();

const toIsoString = (value) => {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (value.toDate) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return null;
};

const normalizeString = (value) => (typeof value === "string" ? value : "");
const normalizeNumber = (value, fallback = 0) => (typeof value === "number" ? value : fallback);
const normalizeArray = (value) => (Array.isArray(value) ? value : []);

const QUERY_STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "or",
  "the",
  "to",
  "for",
  "of",
  "in",
  "on",
  "at",
  "with",
  "no",
  "not",
  "yes",
  "my",
  "me",
  "i",
  "im",
  "its",
  "please",
  "thanks",
  "thank",
  "hello",
  "hi",
  "schedule",
  "scheduled",
  "scheduling",
  "appointment",
  "appointments",
  "book",
  "booking",
  "request",
  "requests",
  "view",
  "viewing",
  "consultation",
  "type",
  "notes",
  "note",
  "question",
  "questions",
  "contact",
  "number",
  "email",
  "phone",
  "call",
  "text",
  "tomorrow",
  "today",
  "next",
  "this",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
  "am",
  "pm",
  "morning",
  "afternoon",
  "evening",
  "residential",
  "commercial",
  "industrial",
  "payment",
  "balance",
  "property",
  "properties",
  "listing",
  "listings",
  "browse",
  "details",
  "detail",
  "show",
]);

const extractQueryTokens = (query) => {
  if (typeof query !== "string") return [];
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .filter((token) => token.length >= 3)
    .filter((token) => !/\d/.test(token))
    .filter((token) => !QUERY_STOP_WORDS.has(token));
};

const tokenMatches = (haystack, token) => {
  if (haystack.includes(token)) return true;
  if (token.endsWith("s") && haystack.includes(token.slice(0, -1))) return true;
  return false;
};

const verifyToken = async (idToken) => {
  if (!idToken || typeof idToken !== "string") {
    throw new Error("Missing Firebase ID token.");
  }
  try {
    return await auth.verifyIdToken(idToken);
  } catch (error) {
    throw new Error("Invalid or expired Firebase ID token.");
  }
};

const getUserData = async (uid) => {
  const ref = db.collection("users").doc(uid);
  const snap = await ref.get();
  if (!snap.exists) {
    return {};
  }
  return snap.data() ?? {};
};

const buildUserProfile = (data) => {
  const transactionsRaw = normalizeArray(data.transactions);
  const transactions = transactionsRaw.map((item) => ({
    label: normalizeString(item?.label),
    amount: normalizeNumber(item?.amount),
    date: normalizeString(item?.date),
    type: item?.type === "credit" ? "credit" : "debit",
  }));
  const creditsFromTx = transactions.filter((t) => t.amount > 0).reduce((sum, t) => sum + t.amount, 0);
  const debitsFromTx = transactions.filter((t) => t.amount < 0).reduce((sum, t) => sum + t.amount, 0);
  const balance = normalizeNumber(data.balance);
  const credits = typeof data.credits === "number" ? data.credits : creditsFromTx;
  const debits = typeof data.debits === "number" ? data.debits : debitsFromTx;
  const available =
    typeof data.available === "number" ? data.available : balance + creditsFromTx + debitsFromTx;

  return { balance, credits, debits, available, transactions };
};

const transactionSchema = z.object({
  label: z.string(),
  amount: z.number(),
  date: z.string(),
  type: z.enum(["credit", "debit"]),
});

const userProfileSchema = z.object({
  balance: z.number(),
  credits: z.number(),
  debits: z.number(),
  available: z.number(),
  transactions: z.array(transactionSchema),
});

const userInfoSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  email: z.string().optional(),
  role: z.string().optional(),
});

const appointmentSchema = z.object({
  id: z.string(),
  userId: z.string(),
  clientName: z.string(),
  clientEmail: z.string(),
  propertyId: z.string(),
  propertyName: z.string(),
  date: z.string(),
  time: z.string(),
  status: z.string(),
  type: z.string(),
  department: z.string().optional(),
  notes: z.string().optional(),
  contact: z.string().optional(),
  responseNote: z.string().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

const inquirySchema = z.object({
  id: z.string(),
  userId: z.string().optional(),
  clientName: z.string().optional(),
  clientEmail: z.string().optional(),
  propertyId: z.string(),
  propertyName: z.string(),
  message: z.string(),
  date: z.string(),
  status: z.string(),
  response: z.string().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

const quotationSchema = z.object({
  id: z.string(),
  customerId: z.string(),
  propertyId: z.string(),
  propertyName: z.string(),
  totalPrice: z.number(),
  downPayment: z.number(),
  loanAmount: z.number(),
  interestRate: z.number(),
  termMonths: z.number(),
  estimatedMonthlyAmortization: z.number(),
  status: z.string(),
  validUntil: z.string().optional(),
  createdAt: z.string().optional(),
});

const propertySchema = z.object({
  id: z.string(),
  name: z.string(),
  location: z.string(),
  price: z.number(),
  type: z.string(),
  status: z.string(),
  description: z.string(),
  image: z.string(),
  features: z.array(z.string()),
  modelUrl: z.string().optional(),
  coordinates: z
    .object({
      lat: z.number(),
      lng: z.number(),
    })
    .optional(),
});

const companySchema = z.object({
  name: z.string(),
  address: z.string(),
  phone: z.string(),
  mobile: z.string().optional(),
  email: z.string(),
  overview: z.string().optional(),
});

const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string(),
  createdAt: z.string().optional(),
});

const getServer = () => {
  const server = new McpServer(
    { name: "philview-firebase-mcp", version: "1.0.0" },
    { capabilities: { tools: {} } }
  );

  server.registerTool(
    "get_user_profile",
    {
      description: "Fetch the signed-in user's profile and balance data.",
      inputSchema: { idToken: z.string().describe("Firebase ID token") },
      outputSchema: z.object({
        user: userInfoSchema,
        profile: userProfileSchema,
      }),
    },
    async ({ idToken }) => {
      const decoded = await verifyToken(idToken);
      const data = await getUserData(decoded.uid);
      if (data.archived) {
        throw new Error("Account is archived.");
      }
      const profile = buildUserProfile(data);
      const user = {
        id: decoded.uid,
        name: typeof data.name === "string" ? data.name : decoded.name,
        email: typeof data.email === "string" ? data.email : decoded.email,
        role: typeof data.role === "string" ? data.role : undefined,
      };
      return {
        content: [{ type: "text", text: "User profile loaded." }],
        structuredContent: { user, profile },
      };
    }
  );

  server.registerTool(
    "list_user_appointments",
    {
      description: "List appointments for the signed-in user.",
      inputSchema: {
        idToken: z.string().describe("Firebase ID token"),
        status: z.string().optional(),
        limit: z.number().optional(),
      },
      outputSchema: z.object({
        appointments: z.array(appointmentSchema),
      }),
    },
    async ({ idToken, status, limit }) => {
      const decoded = await verifyToken(idToken);
      let query = db.collection("appointments").where("userId", "==", decoded.uid);
      if (status) {
        query = query.where("status", "==", status);
      }
      if (typeof limit === "number") {
        query = query.limit(Math.max(1, Math.min(limit, 20)));
      }
      const snap = await query.get();
      const appointments = snap.docs.map((doc) => {
        const data = doc.data() ?? {};
        return {
          id: doc.id,
          userId: normalizeString(data.userId),
          clientName: normalizeString(data.clientName),
          clientEmail: normalizeString(data.clientEmail),
          propertyId: normalizeString(data.propertyId),
          propertyName: normalizeString(data.propertyName),
          date: normalizeString(data.date),
          time: normalizeString(data.time),
          status: normalizeString(data.status) || "Pending",
          type: normalizeString(data.type) || "Viewing",
          department: normalizeString(data.department),
          notes: normalizeString(data.notes),
          contact: normalizeString(data.contact),
          responseNote: normalizeString(data.responseNote),
          createdAt: toIsoString(data.createdAt) ?? undefined,
          updatedAt: toIsoString(data.updatedAt) ?? undefined,
        };
      });
      return {
        content: [{ type: "text", text: `Loaded ${appointments.length} appointment(s).` }],
        structuredContent: { appointments },
      };
    }
  );

  server.registerTool(
    "list_user_inquiries",
    {
      description: "List inquiries or responses for the signed-in user.",
      inputSchema: {
        idToken: z.string().describe("Firebase ID token"),
        limit: z.number().optional(),
      },
      outputSchema: z.object({
        inquiries: z.array(inquirySchema),
      }),
    },
    async ({ idToken, limit }) => {
      const decoded = await verifyToken(idToken);
      let query = db.collection("inquiries").where("userId", "==", decoded.uid);
      if (typeof limit === "number") {
        query = query.limit(Math.max(1, Math.min(limit, 20)));
      }
      const snap = await query.get();
      const inquiries = snap.docs.map((doc) => {
        const data = doc.data() ?? {};
        return {
          id: doc.id,
          userId: normalizeString(data.userId),
          clientName: normalizeString(data.clientName),
          clientEmail: normalizeString(data.clientEmail),
          propertyId: normalizeString(data.propertyId),
          propertyName: normalizeString(data.propertyName),
          message: normalizeString(data.message),
          date: normalizeString(data.date),
          status: normalizeString(data.status) || "New",
          response: normalizeString(data.response),
          createdAt: toIsoString(data.createdAt) ?? undefined,
          updatedAt: toIsoString(data.updatedAt) ?? undefined,
        };
      });
      return {
        content: [{ type: "text", text: `Loaded ${inquiries.length} inquiry(s).` }],
        structuredContent: { inquiries },
      };
    }
  );

  server.registerTool(
    "list_user_quotations",
    {
      description: "List price/financing quotations issued to the signed-in user.",
      inputSchema: {
        idToken: z.string().describe("Firebase ID token"),
        limit: z.number().optional(),
      },
      outputSchema: z.object({
        quotations: z.array(quotationSchema),
      }),
    },
    async ({ idToken, limit }) => {
      const decoded = await verifyToken(idToken);
      let query = db.collection("quotations").where("customerId", "==", decoded.uid);
      if (typeof limit === "number") {
        query = query.limit(Math.max(1, Math.min(limit, 20)));
      }
      const snap = await query.get();
      const quotations = snap.docs.map((doc) => {
        const data = doc.data() ?? {};
        return {
          id: doc.id,
          customerId: normalizeString(data.customerId),
          propertyId: normalizeString(data.propertyId),
          propertyName: normalizeString(data.propertyName),
          totalPrice: normalizeNumber(data.totalPrice),
          downPayment: normalizeNumber(data.downPayment),
          loanAmount: normalizeNumber(data.loanAmount),
          interestRate: normalizeNumber(data.interestRate),
          termMonths: normalizeNumber(data.termMonths),
          estimatedMonthlyAmortization: normalizeNumber(data.estimatedMonthlyAmortization),
          status: normalizeString(data.status) || "sent",
          validUntil: toIsoString(data.validUntil) ?? undefined,
          createdAt: toIsoString(data.createdAt) ?? undefined,
        };
      });
      return {
        content: [{ type: "text", text: `Loaded ${quotations.length} quotation(s).` }],
        structuredContent: { quotations },
      };
    }
  );

  server.registerTool(
    "search_properties",
    {
      description: "Search properties by query or filters.",
      inputSchema: {
        idToken: z.string().describe("Firebase ID token"),
        query: z.string().optional(),
        location: z.string().optional(),
        type: z.string().optional(),
        status: z.string().optional(),
        limit: z.number().optional(),
      },
      outputSchema: z.object({
        properties: z.array(propertySchema),
      }),
    },
    async ({ idToken, query, location, type, status, limit }) => {
      await verifyToken(idToken);
      const snap = await db.collection("properties").get();
      const queryTokens = extractQueryTokens(query);
      const normalizedLocation = location ? location.toLowerCase() : "";
      const normalizedType = type ? type.toLowerCase() : "";
      const normalizedStatus = status ? status.toLowerCase() : "";
      const results = [];
      snap.forEach((doc) => {
        const data = doc.data() ?? {};
        const name = normalizeString(data.name);
        const propertyLocation = normalizeString(data.location);
        const propertyType = normalizeString(data.type);
        const propertyStatus = normalizeString(data.status);
        const description = normalizeString(data.description);
        if (queryTokens.length > 0) {
          const haystack = `${name} ${propertyLocation} ${propertyType} ${description}`.toLowerCase();
          const matchesTokens = queryTokens.every((token) => tokenMatches(haystack, token));
          if (!matchesTokens) {
            return;
          }
        }
        if (normalizedLocation && !propertyLocation.toLowerCase().includes(normalizedLocation)) {
          return;
        }
        if (normalizedType && !propertyType.toLowerCase().includes(normalizedType)) {
          return;
        }
        if (normalizedStatus && !propertyStatus.toLowerCase().includes(normalizedStatus)) {
          return;
        }
        results.push({
          id: doc.id,
          name,
          location: propertyLocation,
          price: normalizeNumber(data.price),
          type: propertyType,
          status: propertyStatus,
          description,
          image: normalizeString(data.image),
          features: normalizeArray(data.features).filter((item) => typeof item === "string"),
          modelUrl: normalizeString(data.modelUrl) || normalizeString(data.glbUrl) || normalizeString(data.glb) || normalizeString(data.model) || undefined,
          coordinates:
            data.coordinates && typeof data.coordinates.lat === "number" && typeof data.coordinates.lng === "number"
              ? { lat: data.coordinates.lat, lng: data.coordinates.lng }
              : undefined,
        });
      });
      const capped = typeof limit === "number" ? Math.max(1, Math.min(limit, 20)) : 10;
      const properties = results.slice(0, capped);
      return {
        content: [{ type: "text", text: `Found ${properties.length} matching property(s).` }],
        structuredContent: { properties },
      };
    }
  );

  server.registerTool(
    "get_property_details",
    {
      description: "Fetch a single property by id or name match.",
      inputSchema: {
        idToken: z.string().describe("Firebase ID token"),
        propertyId: z.string().optional(),
        name: z.string().optional(),
        query: z.string().optional(),
      },
      outputSchema: z.object({
        property: propertySchema.nullable(),
      }),
    },
    async ({ idToken, propertyId, name, query }) => {
      await verifyToken(idToken);
      const snap = await db.collection("properties").get();
      const normalizedName = (name || query || "").toLowerCase();
      let match = null;
      snap.forEach((doc) => {
        if (match) return;
        if (propertyId && doc.id === propertyId) {
          match = { id: doc.id, ...doc.data() };
          return;
        }
        if (normalizedName) {
          const data = doc.data() ?? {};
          const propertyName = normalizeString(data.name).toLowerCase();
          if (propertyName.includes(normalizedName)) {
            match = { id: doc.id, ...data };
          }
        }
      });
      if (!match) {
        return {
          content: [{ type: "text", text: "No matching property found." }],
          structuredContent: { property: null },
        };
      }
      const property = {
        id: match.id,
        name: normalizeString(match.name),
        location: normalizeString(match.location),
        price: normalizeNumber(match.price),
        type: normalizeString(match.type),
        status: normalizeString(match.status),
        description: normalizeString(match.description),
        image: normalizeString(match.image),
        features: normalizeArray(match.features).filter((item) => typeof item === "string"),
        modelUrl:
          normalizeString(match.modelUrl) ||
          normalizeString(match.glbUrl) ||
          normalizeString(match.glb) ||
          normalizeString(match.model) ||
          undefined,
        coordinates:
          match.coordinates && typeof match.coordinates.lat === "number" && typeof match.coordinates.lng === "number"
            ? { lat: match.coordinates.lat, lng: match.coordinates.lng }
            : undefined,
      };
      return {
        content: [{ type: "text", text: "Property details loaded." }],
        structuredContent: { property },
      };
    }
  );

  server.registerTool(
    "get_company_info",
    {
      description: "Return Philview company information.",
      inputSchema: { idToken: z.string().describe("Firebase ID token") },
      outputSchema: z.object({
        company: companySchema,
      }),
    },
    async ({ idToken }) => {
      await verifyToken(idToken);
      // Keep in sync with src/lib/companyInfo.ts (Gap Register B17/B23) — this server deploys
      // separately (Cloud Run) and cannot import the web app's TypeScript module.
      const fallbackCompany = {
        name: "Philstar Marketing & Development Inc.",
        address:
          "11th Floor, Raffles Corporate Center, F. Ortigas Jr. Road, Ortigas Center, Pasig City, Metro Manila",
        phone: "(02) 8706-1092",
        mobile: "0917-890-1726",
        email: "inquiries@philstarmarketing.com.ph",
        overview:
          "Philippine real estate developer established 1986, offering residential, commercial, and industrial properties, with offices in Ortigas (Pasig), Malolos (Bulacan), and Caloocan.",
      };
      let company = fallbackCompany;
      try {
        const snap = await db.collection("settings").doc("company").get();
        if (snap.exists) {
          const data = snap.data();
          company = {
            name: typeof data.name === "string" ? data.name : fallbackCompany.name,
            address: typeof data.address === "string" ? data.address : fallbackCompany.address,
            phone: typeof data.phone === "string" ? data.phone : fallbackCompany.phone,
            mobile: typeof data.mobile === "string" ? data.mobile : fallbackCompany.mobile,
            email: typeof data.email === "string" ? data.email : fallbackCompany.email,
            overview: typeof data.overview === "string" ? data.overview : fallbackCompany.overview,
          };
        }
      } catch {
        // fall through to hardcoded fallback
      }
      return {
        content: [{ type: "text", text: "Company information loaded." }],
        structuredContent: { company },
      };
    }
  );

  server.registerTool(
    "store_chat_message",
    {
      description: "Store a chat message for the signed-in user.",
      inputSchema: {
        idToken: z.string().describe("Firebase ID token"),
        sessionId: z.string().describe("Chat session id"),
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      },
      outputSchema: z.object({ ok: z.boolean() }),
    },
    async ({ idToken, sessionId, role, content }) => {
      const decoded = await verifyToken(idToken);
      const sessionRef = db.collection("users").doc(decoded.uid).collection("chat_sessions").doc(sessionId);
      await sessionRef.set(
        {
          updatedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      await sessionRef.collection("messages").add({
        role,
        content,
        createdAt: FieldValue.serverTimestamp(),
      });
      return {
        content: [{ type: "text", text: "Chat message stored." }],
        structuredContent: { ok: true },
      };
    }
  );

  server.registerTool(
    "get_recent_chat_history",
    {
      description: "Fetch recent chat history for a session.",
      inputSchema: {
        idToken: z.string().describe("Firebase ID token"),
        sessionId: z.string().describe("Chat session id"),
        limit: z.number().optional(),
      },
      outputSchema: z.object({
        messages: z.array(chatMessageSchema),
      }),
    },
    async ({ idToken, sessionId, limit }) => {
      const decoded = await verifyToken(idToken);
      const capped = typeof limit === "number" ? Math.max(1, Math.min(limit, 20)) : 8;
      const messagesSnap = await db
        .collection("users")
        .doc(decoded.uid)
        .collection("chat_sessions")
        .doc(sessionId)
        .collection("messages")
        .orderBy("createdAt", "desc")
        .limit(capped)
        .get();
      const messages = messagesSnap.docs
        .map((doc) => {
          const data = doc.data() ?? {};
          return {
            role: data.role === "assistant" ? "assistant" : "user",
            content: normalizeString(data.content),
            createdAt: toIsoString(data.createdAt) ?? undefined,
          };
        })
        .reverse();
      return {
        content: [{ type: "text", text: `Loaded ${messages.length} message(s).` }],
        structuredContent: { messages },
      };
    }
  );

  server.registerTool(
    "cancel_user_appointment",
    {
      description: "Cancel a pending appointment for the signed-in user.",
      inputSchema: {
        idToken: z.string().describe("Firebase ID token"),
        appointmentId: z.string().describe("Appointment document id"),
      },
      outputSchema: z.object({
        ok: z.boolean(),
        appointmentId: z.string(),
        status: z.string(),
      }),
    },
    async ({ idToken, appointmentId }) => {
      const decoded = await verifyToken(idToken);
      const ref = db.collection("appointments").doc(appointmentId);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new Error("Appointment not found.");
      }
      const data = snap.data() ?? {};
      if (data.userId !== decoded.uid) {
        throw new Error("Unauthorized appointment cancel.");
      }
      await ref.update({
        status: "Cancelled",
        responseNote: data.responseNote ?? "Cancelled by you",
        updatedAt: FieldValue.serverTimestamp(),
      });
      return {
        content: [{ type: "text", text: "Appointment cancelled." }],
        structuredContent: {
          ok: true,
          appointmentId,
          status: "Cancelled",
        },
      };
    }
  );

  return server;
};

const host = process.env.MCP_HOST || "127.0.0.1";
const port = process.env.MCP_FIREBASE_PORT ? Number(process.env.MCP_FIREBASE_PORT) : DEFAULT_PORT;
const app = createMcpExpressApp({ host });

app.post("/mcp", async (req, res) => {
  const server = getServer();
  try {
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
    res.on("close", () => {
      transport.close();
      server.close();
    });
  } catch (error) {
    console.error("Error handling MCP request:", error);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal server error",
        },
        id: null,
      });
    }
  }
});

app.get("/mcp", async (_req, res) => {
  res.writeHead(405).end(
    JSON.stringify({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed.",
      },
      id: null,
    })
  );
});

app.delete("/mcp", async (_req, res) => {
  res.writeHead(405).end(
    JSON.stringify({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed.",
      },
      id: null,
    })
  );
});

app.listen(port, (error) => {
  if (error) {
    console.error("Failed to start MCP Firebase server:", error);
    process.exit(1);
  }
  console.log(`MCP Firebase server listening on http://${host}:${port}/mcp`);
});
