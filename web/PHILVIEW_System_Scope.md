# PHILVIEW System Scope and Product Context

> **Purpose of this file:** This Markdown document is a concise but detailed reference used as the basis for planning, refining, designing, or implementing the PHILVIEW system. It focuses on the main scope, intended outcomes, user roles, modules, limitations, and operational context described in the thesis manuscript.

---

## 1. Project Title

**PHILVIEW: A Multi-Platform Augmented Reality Property Visualization, Customization, and AI-Based Customer Relationship Management System for Philstar Marketing & Development Inc.**

---

## 2. System Summary

PHILVIEW is intended to be a **multi-platform real estate visualization and customer relationship management system** for **Philstar Marketing & Development Inc.**, initially targeted for deployment/testing in **Malolos Heights Estate**.

The system aims to modernize Philstar’s current manual and traditional marketing/customer management processes by combining:

- **Augmented Reality (AR) property visualization**
- **Interior customization through movable 3D elements**
- **AI Agent for real estate inquiries, appointment assistance, and image-based property search**
- **Online access to quotations, payment records, account balances, and financial summaries**
- **Appointment scheduling and confirmation workflows**
- **Role-based web management for company staff**
- **Customer-facing website and Android mobile application**

The core goal is not simply to create a property listing platform. The system is meant to help Philstar improve customer engagement, reduce delays caused by manual workflows, support younger buyers and OFWs, and provide a more visual, accessible, and organized real estate service experience.

---

## 3. Main Problem the System Solves

Philstar currently relies heavily on manual and traditional processes, including:

- Printed brochures, flyers, static images, PDFs, and Messenger-based property sharing
- Manual appointment scheduling through calls, texts, emails, and social media
- Broker-mediated quotation requests
- Accountant-mediated manual computations
- Office-based balance/payment inquiries
- Manual handling of customer inquiries
- Limited immersive visualization before site visits
- Delays when brokers/accountants are overloaded

These issues cause:

- Lower engagement among younger customers
- Difficulty serving OFWs and busy clients across time zones
- Loss of customer momentum due to delayed information
- Scheduling conflicts and communication gaps
- Difficulty finding listings that match customer style preferences
- Lack of financial transparency for property buyers and landowners
- Declining residential sales compared to previous periods

Based on the client interview, Philstar serves approximately **1,700 total clients across residential, commercial, industrial, and venues/events sectors**, with around **15–20 staff members** in the branch. The company also reported that residential new customer numbers declined from an average of **40–50 customers previously** to around **25 customers** in the current year due to manual overload and slower customer engagement.

---

## 4. What the System Actually Wants to Accomplish

PHILVIEW should accomplish the following high-level outcomes:

### 4.1 Improve Property Visualization

Customers should be able to view properties more interactively through AR instead of relying only on brochures, photos, and PDFs.

The mobile app should allow customers to:

- View 3D property models using the phone camera
- Explore interior and exterior representations of properties
- Better understand space, scale, and layout before physical visits
- Experience a more engaging way to evaluate properties remotely

### 4.2 Allow Safe Interior Customization

Customers should be able to customize interior layouts virtually by arranging 3D objects, furniture, and decorative elements.

The customization feature should focus on:

- Furniture placement
- Decorative layout changes
- Interior design arrangement
- Minor visual customization previews

The system should **not** support unsafe or unsupported modifications such as:

- Exterior design changes
- Structural modifications
- Changes to major support structures
- Modifications that affect load-bearing walls
- Excessive structural load additions

Customer-submitted interior customizations should be sent for **director/company review** to ensure compliance with company standards and property safety policies.

### 4.3 Centralize Customer Inquiry Handling

The AI Agent should provide quick responses to real estate-related customer inquiries.

The AI Agent should:

- Answer basic and real estate-related questions
- Provide information about properties, services, schedules, and system usage
- Assist customers with appointment-related actions
- Support document request guidance, where only photocopies of documents may be provided
- Escalate unresolved or complex inquiries to the appropriate staff member

Escalation routing should be based on inquiry type:

- **Broker:** residential, commercial, and industrial property concerns
- **Accountant:** financial, quotation, balance, and payment-record concerns
- **Marketing Coordinator:** venues and events inquiries/bookings

### 4.4 Make Appointment Scheduling More Efficient

Customers should be able to schedule appointments through the platform instead of relying only on calls, texts, emails, or social media.

Appointments may include:

- Property viewings
- Site visits
- Consultations
- Property acquisition meetings
- Events/venue consultations

Staff should be able to review and confirm appointment requests based on availability.

The system should reduce:

- Scheduling conflicts
- Delayed confirmations
- Miscommunication
- Broker overload
- Customer frustration

### 4.5 Provide Financial Transparency Without Online Payments

Customers, property buyers, and landowners should be able to access financial information online, including:

- Quotations
- Payment records
- Outstanding balances
- Monthly dues
- Upcoming payments
- Reserved amounts
- Account summaries
- Recent transactions

However, PHILVIEW must **not process online payments**.

All payments must remain manual and office-based because Philstar handles large payment amounts, including down payments ranging approximately from **₱50,000 to ₱100,000** and full payments reaching millions of pesos. The company requires personal accounting verification, legal/audit trails, and manual/semi-manual financial security procedures.

The system’s financial role is therefore limited to:

- Displaying information
- Improving transparency
- Reducing manual follow-ups
- Helping customers know what to prepare before going to the office
- Supporting accountants by reducing repetitive inquiry overload

### 4.6 Support Image-Based Property Search

Customers should be able to upload an image showing a preferred house style, interior design, layout, or aesthetic.

The AI-powered image input search should:

- Analyze the uploaded image
- Identify similar style/design characteristics
- Recommend matching or similar properties from Philstar’s available listings
- Provide a more visual and intuitive search experience than traditional filters

This feature is intended especially for younger customers who prefer visual browsing and personalized recommendations.

### 4.7 Provide Role-Based Management for Philstar Staff

The web system should support internal staff operations through role-based modules.

Main staff users include:

- Company Owner
- Director
- Broker
- Accountant
- Marketing Coordinator

Each role should have its own dashboard, account settings, notifications, and relevant management functions.

---

## 5. Target Users

### 5.1 Customer Users

Customers include:

- Prospective residential buyers
- Existing property buyers
- Landowners/homeowners
- OFWs
- Younger buyers who prefer fast, visual, and interactive property exploration
- Busy clients who cannot easily visit the office or physical site
- Clients interested in venues and events services

### 5.2 Internal Company Users

Internal Philstar users include:

- Company Owner
- Director
- Brokers
- Accountants
- Marketing Coordinators

---

## 6. Platform Scope

PHILVIEW consists of two major platforms:

### 6.1 Website

The website supports both customers and internal staff.

Primary web purposes:

- Role-based dashboards
- Account management
- Inquiry management
- Appointment management
- Property management
- Financial record viewing/updating
- Customer account management
- Notification access
- AI Agent access for customers
- Balance and quotation access for customers

### 6.2 Android Mobile Application

The mobile app is primarily customer-facing.

Primary mobile purposes:

- Customer registration/login
- Customer dashboard
- AR-based property visualization
- Interior customization
- AI Agent access
- Image input search
- Appointment scheduling
- Inquiry handling
- Balance and account summary viewing
- FAQs
- Notifications

The AR feature is limited to the mobile application because it requires phone camera integration.

---

## 7. User Roles and Modules

## 7.1 Company Owner Module - Website

The Company Owner has the highest-level oversight role.

### Features

#### Login
Allows the company owner to access the system securely.

#### Dashboard
Provides an overview of:

- Admin/director accounts
- Broker accounts
- Accountant accounts
- Marketing coordinator accounts
- Customer accounts
- Active/inactive users
- Recent system interactions
- Property records
- Financial summaries
- Scheduled appointments

#### Create Director Account
Allows the company owner to create director accounts and assign role-based access.

#### Archive Director Account
Allows inactive/outdated director accounts to be archived, restored, or permanently deleted.

#### Account Profile Settings
Allows the owner to update account credentials and profile information.

#### Notifications
Provides alerts about account activities, property updates, system changes, and role-specific activities.

---

## 7.2 Director Module - Website

The Director manages and supervises operational activities.

### Features

#### Login
Allows director access to role-specific system functions.

#### Dashboard
Provides an overview of:

- New customer inquiries
- Recent customer inquiries
- Pending appointments
- Confirmed appointments
- Active customers
- Total customers
- Account balances
- Recent customer transactions
- Properties
- Available units
- Property summaries

#### Director Management
Allows the director to review actions performed by:

- Brokers
- Accountants
- Marketing coordinators
- Customers

#### Appointments
Allows the director to review customer appointment requests and view appointment details.

#### Property Management
Allows the director to review property records, including:

- Property name
- Location
- Category
- Price
- Status

#### Confirmation of Customized Interior
Allows the director to review and approve/reject customer-submitted interior customization designs based on company standards and policies.

#### Create Broker, Accountant, and Marketing Coordinator Accounts
Allows creation of operational staff accounts.

#### Archive Broker, Accountant, and Marketing Coordinator Accounts
Allows archiving of inactive or outdated staff accounts.

#### Account Profile Settings
Allows the director to manage profile credentials.

#### Notifications
Provides alerts about customer management, appointments, property management, and admin/staff account management.

---

## 7.3 Broker Module - Website

The Broker handles property-related inquiries and appointments for residential, commercial, and industrial properties.

### Features

#### Login
Allows broker access to role-specific functions.

#### Dashboard
Provides overview of:

- New inquiries
- Pending appointments
- Active customers
- Recent inquiries
- Today’s appointments
- Property information

#### Inquiries
Allows brokers to view inquiries escalated by the AI Agent for residential, commercial, and industrial concerns.

Broker inquiry records should include:

- Customer name
- Email
- Date received
- Inquiry content
- Status

Brokers should be able to:

- Respond to inquiries
- Mark inquiries as resolved

#### Appointment Confirmation
Allows brokers to view and confirm customer appointment requests for property consultations/viewings.

> Note: The manuscript contains one inconsistent line saying this module allows the “marketing coordinator” to view property appointment requests. For implementation, property-related appointment confirmation should belong to brokers, while venue/event appointment confirmation should belong to marketing coordinators.

#### Property Information
Allows brokers to view customer-specific property details, such as:

- Property type
- Location
- Size
- Price
- Current status

#### Account Profile Settings
Allows brokers to update account credentials.

#### Notifications
Provides alerts about inquiries, appointments, and property information.

---

## 7.4 Accountant Module - Website

The Accountant manages customer financial records, quotations, balances, and financial inquiries.

### Features

#### Login
Allows accountant access to role-specific functions.

#### Dashboard
Provides overview of:

- Total customers
- Account balances
- Properties
- Available units
- Recent customer transactions
- Property summaries

#### Customers
Allows accountants to view and edit customer records, including:

- Name
- Email
- Contact number
- Balance
- Join date

#### New Customer
Allows accountants to create new customer records with initial balance/account details.

#### Property Management
Allows accountants to edit property details, including:

- Name
- Location
- Category
- Price
- Status

#### Inquiries
Allows accountants to view financial inquiries escalated by the AI Agent.

Accountants should be able to:

- Respond to financial inquiries
- Provide quotation/balance-related guidance
- Mark inquiries as resolved

#### Archive Customer Accounts
Allows inactive/outdated customer accounts to be archived, restored, or permanently deleted.

#### Account Profile Settings
Allows accountants to manage account credentials.

#### Notifications
Provides alerts about financial transactions, account updates, property records, and system-related events.

---

## 7.5 Marketing Coordinator Module - Website

The Marketing Coordinator handles venues and events-related inquiries and appointments.

### Features

#### Login
Allows marketing coordinator access to role-specific functions.

#### Dashboard
Provides overview of venue and event activities, including:

- Schedules
- Customer requests
- Ongoing events
- Follow-ups

#### Inquiries
Allows marketing coordinators to view inquiries about venues and events escalated by the AI Agent.

Marketing coordinators should be able to:

- View customer details
- Respond to inquiries
- Mark inquiries as resolved

#### Appointment Confirmation
Allows marketing coordinators to confirm appointment requests related to events and venues based on availability.

#### Account Profile Settings
Allows marketing coordinators to update credentials.

#### Notifications
Provides alerts about inquiries, appointment confirmations, and venue/event-related updates.

---

## 7.6 Customer Module - Website

The customer website module supports non-AR customer activities.

### Features

#### Registration
Allows customers to create accounts.

#### Login
Allows customers to access their account.

#### Dashboard
Provides overview of:

- Scheduled property viewings
- Account balance
- Active properties
- Upcoming payment due dates
- Inquiries
- Featured properties

#### AI Agent
The AI Agent supports:

##### Appointment Assistance
Customers can schedule meetings, site visits, property acquisitions, and consultations.

##### Inquiries
Customers can ask real estate-related questions. Unresolved questions are escalated to staff.

##### Image Input Search
Customers can upload images of preferred property styles/designs and receive similar property recommendations.

#### Balance
Customers can view:

- Available balance
- Monthly dues
- Upcoming payments
- Reserved amounts
- Account summaries
- Recent transactions

#### Frequently Asked Questions
Provides self-service answers about system features, services, and troubleshooting.

#### Account Profile Settings
Allows customers to update their profile and credentials.

#### Notifications
Provides alerts about:

- Account activity
- Property updates
- Appointments
- Payment reminders
- System events

---

## 7.7 Customer Module - Android Mobile Application

The mobile customer module includes all major customer functions plus AR features.

### Features

#### Registration
Allows customers to create accounts.

#### Login
Allows customers to access the mobile app.

#### Dashboard
Provides overview of:

- Scheduled property viewings
- Account balance
- Active properties
- Upcoming payment due dates
- Inquiries
- Featured properties

#### AR-Based Property Visualization
Allows customers to use their phone camera to view 3D models of properties in augmented reality.

This should support:

- Interior visualization
- Exterior visualization
- Realistic spatial preview
- Remote property exploration

#### Interior Customization
Allows customers to manually arrange virtual 3D furniture/decorative elements.

Finalized arrangements should be submitted to the director/company for review.

#### AI Agent
Supports:

- Appointment scheduling
- Real estate inquiries
- Escalation to staff
- Image input search

#### Balance
Displays financial account information.

#### Frequently Asked Questions
Provides self-service help.

#### Account Profile Settings
Allows customers to update credentials/profile.

#### Notifications
Provides customer alerts.

---

## 8. Core Functional Requirements

### 8.1 Authentication and Role-Based Access

The system must support secure login and registration where applicable.

Roles should have separate permissions:

- Company Owner
- Director
- Broker
- Accountant
- Marketing Coordinator
- Customer

Users should only access features relevant to their role.

### 8.2 Property Management

Authorized staff should be able to manage property records, including:

- Property name
- Location
- Category
- Price
- Status
- Availability
- Property details
- Related visual/3D assets where applicable

### 8.3 Customer Management

The system should store and manage customer profiles, including:

- Name
- Contact details
- Email
- Account status
- Property interest/active properties
- Financial records where applicable
- Inquiry history
- Appointment history

### 8.4 Inquiry Management

The system should support:

- AI Agent inquiry handling
- Escalation to staff
- Staff response management
- Status tracking
- Resolution marking

### 8.5 Appointment Management

The system should support:

- Customer appointment requests
- Appointment date/time selection
- Staff review and confirmation
- Appointment status tracking
- Notifications

### 8.6 AR Visualization

The Android app should support:

- Camera-based AR viewing
- 3D property model rendering
- Interior/exterior preview where assets are available
- Mobile-only AR access

### 8.7 Interior Customization

The Android app should support:

- Placing/moving 3D furniture and decorative items
- Previewing design arrangements
- Saving/submitting finalized designs
- Director review/confirmation

### 8.8 AI Agent

The AI Agent should support:

- Real estate-related Q&A
- Appointment scheduling assistance
- Inquiry categorization
- Escalation when it cannot answer
- Image-based property search/recommendation

The AI Agent should be limited to real estate and PHILVIEW/Philstar-related concerns.

### 8.9 Image Input Search

The system should support:

- Image upload
- Image analysis
- Similar property recommendation
- Linking recommendations to Philstar listings

### 8.10 Financial Information Access

The system should display:

- Quotations
- Account balances
- Payment records
- Outstanding balances
- Monthly dues
- Recent transactions

But the system must not allow online payment transactions.

### 8.11 Notifications

The system should notify users about role-relevant events:

- Appointment updates
- Inquiry updates
- Payment reminders
- Account activity
- Property updates
- Staff/admin activities

---

## 9. Non-Functional Requirements and Constraints

### 9.1 Platform Constraints

- Android app must support **Android 10 and above**.
- Website should support modern stable versions of:
  - Google Chrome
  - Mozilla Firefox
  - Microsoft Edge

### 9.2 AR Constraints

- AR is mobile-only due to camera integration.
- AR depends on Android device capability and camera access.
- 3D model performance should be optimized for mobile devices.

### 9.3 Payment Constraint

- No online payments.
- All actual payments remain manual and office-based.
- Financial features are informational only.

### 9.4 Customization Constraints

Allowed:

- Furniture arrangement
- Decorative element placement
- Interior finishing visualization
- Paint/tile/cabinetry preview if supported

Not allowed:

- Exterior modification
- Load-bearing wall changes
- Foundation changes
- Major structural modifications
- Unsupported engineering changes

### 9.5 AI Scope Constraint

The AI Agent should stay within:

- Real estate concerns
- Philstar service information
- Property inquiries
- Appointment assistance
- Balance/quotation guidance
- System FAQs

It should escalate instead of guessing when uncertain.

---

## 10. Recommended Technology Stack from Manuscript

The manuscript lists the following tools/software:

### Mobile/AR

- Android Studio
- ARCore
- SceneView
- Filament

### Web/Backend

- React.js / framework-style React stack
- Node.js
- Firebase
  - Authentication
  - Firestore
  - Cloud Storage
  - Serverless functions if needed

### AI/ML

- Hugging Face
- PyTorch
- LangChain

### Development Tools

- Visual Studio / Visual Studio Code equivalent

> Note: The manuscript describes React.js as having framework-like features such as routing, server-side rendering, and API routes. If implementing, clarify whether the intended stack is actually **Next.js** rather than plain React.js.

---

## 11. Suggested Development Guidance

When designing or implementing PHILVIEW, prioritize the system this way:

### Priority 1: Clarify System Architecture

Define:

- Web app architecture
- Android app architecture
- Firebase data model
- Role-based authentication
- Shared backend/API structure
- AI Agent integration approach
- AR model asset pipeline

### Priority 2: Build Core Data Models

Suggested entities:

- User
- Role
- CustomerProfile
- StaffProfile
- Property
- PropertyCategory
- PropertyAsset3D
- Appointment
- Inquiry
- InquiryEscalation
- FinancialAccount
- Quotation
- PaymentRecord
- BalanceRecord
- CustomizationSubmission
- Notification
- FAQ
- VenueEventBooking

### Priority 3: Implement Role-Based Web Dashboards

Start with:

- Authentication
- Customer dashboard
- Broker inquiry management
- Accountant financial management
- Director review workflows
- Appointment confirmation

### Priority 4: Implement Mobile Customer Features

Start with:

- Login/registration
- Customer dashboard
- Property list/details
- Balance view
- Appointment scheduling
- AI Agent UI

Then add:

- AR visualization
- Interior customization
- Customization submission
- Image input search

### Priority 5: AI Agent and Escalation

The AI Agent should not be treated as a fully autonomous decision-maker. It should operate as a support layer that:

- Answers common questions
- Classifies inquiries
- Retrieves available property/system information
- Escalates to humans when uncertain

### Priority 6: Avoid Online Payment Implementation

Do not design or implement payment gateways, e-wallets, card processing, or online payment flows unless the project scope changes.

Financial modules should remain read-only/informational for customers, with update permissions limited to authorized staff.

---

## 12. Suggested System Success Criteria

PHILVIEW can be considered successful if it:

- Lets customers explore properties visually through AR
- Allows customers to arrange interior 3D elements safely
- Reduces manual inquiry load for brokers/accountants/marketing coordinators
- Provides customers faster access to property, quotation, and balance information
- Allows appointments to be requested and confirmed through the system
- Provides clear escalation when the AI Agent cannot resolve a concern
- Helps younger customers and OFWs access property information without needing immediate site visits
- Keeps payments manual while improving financial transparency
- Gives Philstar staff organized dashboards for managing customers, properties, inquiries, appointments, and records

---

## 13. Known Ambiguities / Items to Clarify

These should be clarified before final implementation:

1. **React.js vs Next.js**  
   The manuscript describes framework-level features such as routing, SSR, and API routes, which are closer to Next.js.

2. **Exact AI Model Strategy**  
   Clarify whether the AI Agent will use:
   - Rule-based FAQ retrieval
   - RAG over company documents/property data
   - Hugging Face-hosted model
   - Local model
   - External API

3. **Image Search Scope**  
   Clarify if image-based search matches:
   - Exterior house style
   - Interior design style
   - Floor layout
   - Furniture/decor only
   - All of the above

4. **3D Asset Availability**  
   Clarify whether Philstar will provide 3D models, floor plans, and property assets, or if the development team must create them.

5. **Customization Review Role**  
   The manuscript assigns confirmation to the Director, while the interview mentions Architect/Interior Designer review. Clarify if the Director is the system approver or if an Architect/ID role should be added.

6. **Geolocation/Interactive Map** — **RESOLVED 2026-09-13: confirmed IN SCOPE, and built.**  
   The synthesis mentioned a geolocation-enabled property map without the detailed scope defining it. Bench confirmed the intent directly — *"the site plan and the map should be in one place; when I zoom in on the location of Malolos Heights in Google Maps, I should see the site plan itself, and within that, each lot"* — and it now ships on web as three layers on one Google Map: PMDI's subdivision plan drawn as a georeferenced ground overlay at the estate's real location, every for-sale parcel as a tappable polygon coloured from live `lots/` status, and PMDI's nearby establishments as toggleable category-filtered markers. A flat, map-free Site Plan view exists alongside it as a third view mode on the public Properties page.  
   **Scope boundaries that come with it, so this does not re-open as something larger:** a lot is not a property (selling a house design must never mark a parcel sold); reserving or paying for a lot stays out, because the thesis forbids online payments — **enquiry is the action a customer can take**; only the parcels actually for sale are interactive, and estate land such as the parks, the clubhouse and the road lots is drawn artwork with no document behind it; and per-lot 3D/AR placement of a chosen design on a chosen parcel is **not** included.  
   **Android carries the flat lot map; the georeferenced overlay and the amenity markers are web-only so far** — that is a build-order gap, not a scope decision. See `DEVELOPER_GUIDE.md`'s *Site Plan & Lot Map* section, which is authoritative on every number.

7. **Document Requests**  
   Clarify how photocopies of legal documents are requested, approved, and delivered. Ensure privacy/security controls.

8. **Initial Deployment Scope**  
   The client mentioned trial deployment in Malolos Heights Estate before expansion. Clarify if the first version should only include Malolos Heights properties.

---

## 14. Out of Scope

Unless explicitly changed, the following are out of scope:

- Online payment processing
- Payment gateway integration
- E-wallet/card/bank transfer processing
- Fully automated legal document issuance
- Structural modification approval automation
- Exterior redesign tools
- iOS application support
- AR support on web browsers
- Non-real-estate chatbot conversations
- Replacing human brokers/accountants/marketing coordinators entirely

---

## 15. One-Sentence Product Vision

**PHILVIEW is a multi-platform AR and AI-assisted real estate customer management system that helps Philstar Marketing & Development Inc. make property exploration, inquiry handling, appointment scheduling, and financial information access faster, more visual, more transparent, and more organized while keeping sensitive transactions and approvals under human control.**
