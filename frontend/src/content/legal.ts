/**
 * The Privacy Policy and the Rental Terms: the wording ELA's Car Rental uses, with Liahona's name, services,
 * place and phone number. `content.legal` in ./index.ts holds them. Staff can replace either one in the
 * Website editor; until they do, the website shows this text.
 *
 * In a section's body, a string is a paragraph, `{ heading }` a smaller heading and `{ list }` a bulleted list.
 * [text](https://…) in any of them becomes a link.
 */
const COMPANY = "Liahona Tours & Car Rental";

export type LegalBlock = string | { heading: string } | { list: readonly string[] };

export interface LegalText {
  meta: { title: string; description: string };
  title: string;
  subtitle: string;
  /** Before the first section. */
  intro: readonly string[];
  sections: readonly { title: string; body: readonly LegalBlock[] }[];
}

export const PRIVACY_POLICY: LegalText = {
  meta: {
    title: "Privacy Policy",
    description: `How ${COMPANY} collects, uses and keeps your personal information.`,
  },
  title: "Privacy Policy",
  subtitle: "How we handle your personal information.",
  intro: ["Last updated 29 December 2026."],
  sections: [
    {
      title: "Who We Are",
      body: [
        `${COMPANY} (“we”, “us”) rents out cars, vans and motorcycles and runs transfers and day tours in Palawan, Philippines. Our office is in Puerto Princesa City, Palawan.`,
        "We are responsible for the personal information you give us through this website, by phone and through our social media and messaging accounts. We handle it in line with the Data Privacy Act of 2012 (Republic Act No. 10173) and the rules of the National Privacy Commission.",
      ],
    },
    {
      title: "What Personal Data We Collect",
      body: [
        {
          list: [
            "When you book: your full name, email address, mobile number, driver’s license number, pickup and return places, dates and times, and any notes you add.",
            "Your documents: photos of a valid government-issued ID, a proof of billing and your driver’s license. These show your name, address, photo, date of birth and ID numbers.",
            "When you pay: the payment method, amount, reference number and status of your payment. We do not see or keep your card, wallet or bank login details.",
            "When you make an account: your email address and the details you choose to save to it.",
            "When you contact us or leave a review: your name, email address, mobile number, message, booking reference, rating and review.",
            "When you use the website: basic technical information such as your IP address, browser and the pages you open, which our hosting providers record to keep the website running and secure.",
          ],
        },
      ],
    },
    {
      title: "Why We Use It",
      body: [
        "To take, check and manage your booking, including confirming who you are and that you are allowed to drive before we hand over a Vehicle.",
        "To take payments and send you receipts, booking confirmations, payment links, login codes and updates about your rental.",
        "To deliver and fetch vehicles at the place you chose, and to contact you about your rental.",
        "To answer your messages and to read reviews. We show a review on the website only if our team chooses to, with the name you gave, your rating and your comment. Your booking reference is never shown.",
        "To protect our vehicles and customers, prevent fraud, settle claims for damage, accidents or traffic violations, and meet our legal, tax and accounting duties. We use your information only because it is needed for your rental contract, because the law requires it, because we have a legitimate interest in protecting our business and vehicles, or because you agreed to it. We do not sell your personal information, and we do not use it for marketing without your consent.",
      ],
    },
    {
      title: "Who Can See It",
      body: [
        "Only our authorized staff can see your booking details and documents, and only as far as their work needs it. Your document photos are kept in private storage that the public cannot open.",
        "We share information only with service providers that help us run the business, and only what they need: Supabase (our database, file storage and login), Vercel (website hosting), Resend (sending emails), Google Maps (finding the address of a map pin), and the payment provider you choose: PayMongo for GCash and Maya, PayPal or Wise. Some of these providers store data outside the Philippines, and they must protect it.",
        "We may also share information when the law requires it, such as with the police, the Land Transportation Office, courts or insurers after an accident, theft or traffic violation involving a rented vehicle.",
      ],
    },
    {
      title: "How Long We Keep It",
      body: [
        "Booking and payment records are kept for as long as tax and accounting laws require us to keep them.",
        "Document photos are kept only while we need them for the rental and for any claim about it, and are then deleted.",
        "Messages from the contact form and reviews are kept until you ask us to delete them, or until we no longer need them.",
        "Details saved to your account are kept until you delete them or ask us to delete your account.",
      ],
    },
    {
      title: "Saved Details and Cookies",
      body: [
        "If you have an account, your name, email, mobile number and driver’s license number are saved to it so we can offer to fill them in on future bookings. They are only filled in if you choose yes.",
        "We use one login cookie, only to keep you signed in. We do not use advertising or tracking cookies.",
        "Your browser also remembers your light or dark mode choice and the booking you are in the middle of. This stays on your device and is removed when you close the tab or clear your browser.",
      ],
    },
    {
      title: "How We Protect It",
      body: [
        "The website uses a secure (HTTPS) connection. Access to customer information is limited to staff accounts, and document photos are kept in private storage.",
        "No system is perfectly safe. If a breach puts your information at real risk, we will tell you and the National Privacy Commission as the law requires.",
      ],
    },
    {
      title: "Your Rights and How to Ask",
      body: [
        "Under the Data Privacy Act you have the right to be informed about how your data is used, to see a copy of it, to have wrong or incomplete data corrected, to object to its use, to have it deleted or blocked, to get it in a format you can take elsewhere, and to be paid damages if it is misused.",
        "To use any of these rights, contact us using the details below. We may ask you to confirm who you are first. We will reply as soon as we can, and within 30 days. We may need to keep some information when the law requires it or while a claim about a rental is open.",
        "If you are not happy with our answer, you can complain to the National Privacy Commission at [privacy.gov.ph](https://privacy.gov.ph).",
      ],
    },
    {
      title: "Children",
      body: ["Our services are for adults. We do not knowingly collect information from anyone under 18."],
    },
    {
      title: "Changes to This Policy",
      body: [
        "We may update this policy when our services or the law change. The date at the top shows when it last changed. If the changes are important, we will tell customers with an account by email.",
      ],
    },
    {
      title: "Privacy Contact",
      body: [
        `Data Protection Officer, ${COMPANY}`,
        "Phone: 0907 807 5876",
        "Address: Puerto Princesa City, Palawan",
        "You can also send us a message through the contact page.",
      ],
    },
  ],
};

export const RENTAL_TERMS: LegalText = {
  meta: {
    title: "Rental Terms and Conditions",
    description: `The terms that apply when you rent a vehicle from ${COMPANY}.`,
  },
  title: "Rental Terms and Conditions",
  subtitle: "The terms that apply to every rental.",
  intro: [
    `These Terms and Conditions govern all vehicle rental transactions with ${COMPANY}. By making a reservation, paying any booking fee or rental charge, signing the rental agreement, or accepting the vehicle, the customer acknowledges that they have read, understood, and agreed to these Terms and Conditions.`,
  ],
  sections: [
    {
      title: "1. Reservations and Booking",
      body: [
        `1.1. All reservations are subject to vehicle availability and confirmation by ${COMPANY}.`,
        "1.2. Customers must provide accurate and complete personal information and valid identification documents required for the rental.",
        `1.3. A reservation is considered confirmed once the applicable payment has been received and the booking has been acknowledged by ${COMPANY}.`,
        "1.4. Customers must verify their booking details, including rental dates, pickup location, return location, vehicle type, and rental duration.",
        `1.5. Special requests are subject to availability and written confirmation by ${COMPANY}.`,
      ],
    },
    {
      title: "2. Customer Eligibility and Requirements",
      body: [
        "2.1. Customers must possess a valid driver’s license appropriate for the vehicle being rented.",
        `2.2. Customers must meet the age and other eligibility requirements communicated by ${COMPANY}.`,
        "2.3. Customers must provide valid identification and any other documents reasonably required to verify their identity and eligibility.",
        `2.4. ${COMPANY} reserves the right to decline a rental when the customer fails to meet the requirements or when there are reasonable grounds to believe that the vehicle may be used unlawfully or unsafely.`,
      ],
    },
    {
      title: "3. Payment and Reservation Policy",
      body: [
        "3.1. Short-Term Rentals (Less Than One Month)",
        "For rentals lasting less than one (1) month, customers may choose between the following payment options.",
        { heading: "Option A: Full Payment Upon Booking" },
        {
          list: [
            "a. The customer may pay 100% of the total rental fee upon reservation.",
            "b. If the customer cancels the confirmed reservation, a cancellation fee equivalent to 20% of the total rental amount shall apply.",
            "c. The remaining 80% shall be refundable, subject to the applicable rental agreement and any lawful deductions.",
          ],
        },
        { heading: "Option B: 20% Down Payment" },
        {
          list: [
            "a. The customer must pay a down payment equivalent to 20% of the total rental amount to secure the reservation.",
            "b. The 20% down payment is non-refundable if the customer cancels the reservation, subject to applicable law.",
            "c. The remaining 80% must be paid upon vehicle turnover and before the vehicle is released to the customer.",
            "d. Failure to pay the remaining balance before vehicle release may result in cancellation of the reservation. The down payment shall remain non-refundable, subject to applicable law.",
          ],
        },
        "3.2. Long-Term Rentals (One Month or Longer)",
        "For rentals lasting one (1) month or longer, including exactly one month, the following conditions apply:",
        {
          list: [
            "a. The customer must pay a security deposit equivalent to one (1) month of the agreed rental fee.",
            "b. The security deposit is separate from the rental payment and does not automatically serve as payment for the final month of the rental.",
            "c. The security deposit may be applied to unpaid rental fees, documented vehicle damage attributable to the customer, missing vehicle accessories, or other outstanding charges permitted under the rental agreement and applicable law.",
            "d. The security deposit shall not be automatically forfeited. Deductions must be supported by the rental agreement and documented charges.",
            "e. Any remaining refundable balance shall be returned after vehicle return, inspection, and settlement of outstanding obligations, within the period specified in the long-term rental agreement.",
            "f. Payment schedules, renewal terms, and additional conditions shall be stated in the applicable long-term rental agreement.",
          ],
        },
      ],
    },
    {
      title: "4. Cancellation and No-Show Policy",
      body: [
        "4.1. Cancellation of Reservations Secured by a 20% Down Payment",
        "If a customer cancels a reservation secured through a 20% down payment, the down payment shall be non-refundable, subject to applicable law.",
        "4.2. Cancellation of Fully Paid Reservations",
        "If a customer has paid 100% of the rental amount upon booking and subsequently cancels the reservation, a cancellation fee equivalent to 20% of the total rental amount shall apply. The remaining 80% shall be refunded, subject to the applicable rental agreement and any lawful deductions.",
        "4.3. No-Show Policy",
        `A no-show occurs when a customer fails to appear at the agreed vehicle pickup location at the scheduled date and time without prior notice or an arrangement approved by ${COMPANY}.`,
        { heading: "In the event of a no-show:" },
        {
          list: [
            "a. The reservation may be considered cancelled by the customer.",
            "b. All payments made for the reservation shall be non-refundable, including the 20% down payment or the full rental amount paid upon booking, subject to applicable law.",
            `c. ${COMPANY} may release the reserved vehicle for other bookings.`,
            `d. Any exception shall be at the discretion of ${COMPANY}, subject to applicable law.`,
          ],
        },
        "4.4. Changes to Reservations",
        `Requests to change the booking date, rental duration, vehicle type, or pickup time are subject to vehicle availability and approval by ${COMPANY}. Additional charges resulting from approved changes must be paid by the customer.`,
        "4.5. Company-Initiated Cancellation",
        `If ${COMPANY} cannot provide the confirmed vehicle and cannot offer an acceptable replacement, any refund due to the customer shall be handled in accordance with the rental agreement and applicable law.`,
      ],
    },
    {
      title: "5. Vehicle Inspection and Documentation",
      body: [
        `5.1. The customer and ${COMPANY} should inspect the vehicle together before turnover.`,
        "5.2. Existing scratches, dents, damage, tire condition, fuel level, mileage, and vehicle accessories should be documented through photographs, videos, or a written inspection checklist.",
        "5.3. Customers are encouraged to take their own photographs and videos before leaving the pickup location.",
        "5.4. Any existing damage or concern must be reported and recorded before the vehicle is accepted.",
        "5.5. Upon return, the vehicle shall be inspected and compared with the initial inspection records.",
        "5.6. The customer may be held responsible for new damage attributable to their possession or use of the vehicle, subject to the rental agreement and applicable law.",
      ],
    },
    {
      title: "6. Authorized Vehicle Use",
      body: [
        "6.1. The vehicle shall be used only for lawful purposes and in accordance with Philippine traffic laws and regulations.",
        "6.2. The customer shall not use the vehicle for racing, unauthorized commercial activities, illegal transportation, or any other prohibited purpose.",
        "6.3. The customer shall not allow an unauthorized person to drive the vehicle.",
        "6.4. The vehicle shall not be driven under the influence of alcohol, illegal drugs, or any substance that impairs driving ability.",
        "6.5. The customer shall not overload the vehicle beyond its legal passenger or cargo capacity.",
        `6.6. The customer shall not use the vehicle for off-road travel or on routes unsuitable for the vehicle without prior written approval from ${COMPANY}.`,
        "6.7. The customer shall not sublease, lend, sell, pledge, or transfer possession of the vehicle to another person without written authorization.",
      ],
    },
    {
      title: "7. Rental Period and Extensions",
      body: [
        "7.1. The rental period begins at the agreed turnover time and ends at the agreed return time.",
        `7.2. Customers who wish to extend their rental must obtain approval from ${COMPANY} before the scheduled return time.`,
        "7.3. Additional rental charges must be paid according to the approved extension arrangement.",
        "7.4. Failure to obtain an extension or return the vehicle on time may result in additional charges under the rental agreement.",
        `7.5. Customers must not assume that an extension has been approved unless confirmation has been received from ${COMPANY}.`,
      ],
    },
    {
      title: "8. Late Returns",
      body: [
        "8.1. Customers must return the vehicle at the agreed date, time, and location.",
        "8.2. Late returns may incur additional rental charges based on the rates disclosed in the booking confirmation or rental agreement.",
        `8.3. If a delay is expected, the customer must notify ${COMPANY} as soon as reasonably possible.`,
        "8.4. Repeated failure to return the vehicle as agreed may constitute a breach of the rental agreement and may result in lawful vehicle recovery measures.",
      ],
    },
    {
      title: "9. Fuel Policy",
      body: [
        "9.1. The vehicle shall be provided with the fuel level recorded during turnover.",
        "9.2. Unless otherwise agreed in writing, the customer must return the vehicle with the same fuel level.",
        "9.3. If the vehicle is returned with less fuel than recorded at turnover, the customer may be charged for the fuel shortfall and any disclosed refueling service fee.",
      ],
    },
    {
      title: "10. Traffic Violations, Tolls, and Parking",
      body: [
        "10.1. The customer is responsible for traffic violations, parking penalties, toll charges, and other expenses incurred during the rental period, except where applicable law provides otherwise.",
        `10.2. If ${COMPANY} receives a notice or charge arising from the customer’s use of the vehicle, the customer shall reimburse the company for legitimate amounts attributable to the rental period.`,
        "10.3. Any administrative or processing fee must be disclosed in the rental agreement or otherwise agreed upon and must be lawful.",
        "10.4. Customers must comply with applicable traffic laws and cooperate with lawful inquiries relating to incidents during the rental period.",
      ],
    },
    {
      title: "11. Accidents, Damage, and Theft",
      body: [
        `11.1. The customer must immediately notify ${COMPANY} of any accident, collision, theft, attempted theft, fire, or significant vehicle damage.`,
        "11.2. Where required, the customer must notify the appropriate authorities and obtain the relevant police or incident report.",
        `11.3. Customers must not admit legal liability, settle third-party claims on behalf of ${COMPANY}, or authorize repairs at the company’s expense without authorization, except where immediate action is reasonably necessary for safety or required by law.`,
        "11.4. The customer may be held financially responsible for loss or damage attributable to their negligence, misuse, unauthorized use, breach of the rental agreement, or other legally recognized grounds, subject to applicable law and the insurance policy.",
        "11.5. Any damage charges must be supported by reasonable documentation, such as photographs, inspection reports, repair estimates, or invoices.",
        "11.6. The customer must cooperate with reasonable investigations and insurance claim procedures.",
      ],
    },
    {
      title: "12. Insurance and Liability",
      body: [
        "12.1. Any insurance coverage applicable to the vehicle is subject to the actual policy wording, limits, exclusions, deductibles, and conditions issued by the insurer.",
        "12.2. Customers should request clarification regarding applicable coverage, exclusions, deductibles, and procedures before accepting the vehicle.",
        "12.3. Insurance coverage shall not be represented as unlimited or guaranteed for every incident.",
        "12.4. The customer may be responsible for amounts not covered by insurance when responsibility is established under the rental agreement and applicable law.",
        "12.5. Nothing in these Terms and Conditions shall exclude or limit any liability that cannot lawfully be excluded or limited under Philippine law.",
      ],
    },
    {
      title: "13. Vehicle Breakdown and Emergencies",
      body: [
        `13.1. The customer must promptly notify ${COMPANY} if the vehicle develops a mechanical problem, warning light, tire issue, or other condition that may affect safety.`,
        "13.2. The customer must stop driving when continued operation could reasonably endanger occupants or cause further vehicle damage.",
        `13.3. Customers must not authorize major repairs or replacement parts without approval from ${COMPANY}, except where immediate action is reasonably necessary to protect life or safety.`,
        "13.4. Responsibility for towing, repairs, replacement transportation, or other expenses shall be determined by the circumstances, the rental agreement, applicable insurance coverage, and applicable law.",
      ],
    },
    {
      title: "14. Rentals with a Driver",
      body: [
        "14.1. For rentals that include a driver, the customer must comply with the agreed itinerary, schedule, passenger capacity, and service conditions.",
        "14.2. Additional hours, route changes, waiting time, overnight stays, meals, accommodation, parking, tolls, or other expenses shall be handled according to the confirmed quotation or service agreement.",
        "14.3. The driver must not be instructed to engage in illegal, dangerous, or unauthorized activities.",
        `14.4. ${COMPANY} may decline requests that would violate applicable laws, safety requirements, or the agreed service conditions.`,
      ],
    },
    {
      title: "15. Vehicle Tracking and Security",
      body: [
        "15.1. Vehicles may be equipped with GPS tracking or other security devices for vehicle location, theft prevention, fleet management, and recovery purposes.",
        "15.2. Any collection or processing of personal information associated with vehicle tracking shall be handled in accordance with the company’s privacy notice and applicable data protection laws.",
        "15.3. Customers must not remove, disable, tamper with, or interfere with vehicle security equipment.",
      ],
    },
    {
      title: "16. Vehicle Return",
      body: [
        "16.1. The vehicle must be returned to the agreed location at the agreed time unless another arrangement has been approved.",
        "16.2. The customer must return all keys, documents, accessories, and equipment provided with the vehicle.",
        "16.3. The vehicle should be returned in substantially the same condition as at turnover, except for ordinary wear and tear.",
        "16.4. New damage, missing accessories, excessive dirt requiring special cleaning, or other customer-attributable costs may be charged where permitted under the rental agreement and applicable law.",
        "16.5. The parties should document the vehicle’s condition upon return through photographs, videos, or a written inspection report.",
      ],
    },
    {
      title: "17. Breach of Terms, Unreachable Renters, and Vehicle Recovery",
      body: [
        "17.1. Breach of Rental Agreement",
        `${COMPANY} may terminate the rental or take lawful steps to recover the vehicle if the customer materially breaches the rental agreement, fails to pay amounts due, uses the vehicle unlawfully, or creates a serious safety or security risk.`,
        "17.2. Unreachable Renter Policy: 24 Consecutive Hours",
        `If the renter becomes unreachable for twenty-four (24) consecutive hours during the rental period despite reasonable attempts by ${COMPANY} to contact them, ${COMPANY} may treat the situation as a potential vehicle security risk. The renter is required to maintain an active and reliable means of communication throughout the rental period and to promptly inform ${COMPANY} of any circumstances that may prevent communication.`,
        "17.3. Right to Initiate Vehicle Recovery",
        `If the renter remains unreachable for twenty-four (24) consecutive hours and there are reasonable grounds to believe that the vehicle may be lost, concealed, abandoned, unlawfully retained, at risk of theft, or used in violation of the rental agreement, ${COMPANY} reserves the right to initiate appropriate vehicle recovery procedures. Under these circumstances:`,
        {
          list: [
            `a. ${COMPANY} may contact the renter through available telephone numbers, messaging platforms, email addresses, or other contact details provided during booking.`,
            `b. ${COMPANY} may contact the renter’s registered emergency contact or another authorized contact where appropriate and legally permitted.`,
            `c. ${COMPANY} may issue a notice requiring the renter to respond immediately and confirm the vehicle’s location and condition.`,
            `d. ${COMPANY} may arrange for the recovery or pullout of the vehicle without further consent from the renter where legally authorized. Recovery may be carried out through an authorized recovery service or with assistance from the appropriate authorities when necessary.`,
            `e. Where circumstances indicate possible unlawful retention, concealment, theft, or another offense, ${COMPANY} may report the matter to the appropriate authorities and pursue available legal remedies.`,
            "f. The renter may be held responsible for reasonable, documented vehicle recovery expenses and other resulting losses where permitted by the rental agreement and applicable law.",
            "g. The renter remains responsible for legitimate outstanding rental fees and other obligations under the rental agreement until the vehicle is lawfully recovered or the rental is otherwise terminated.",
          ],
        },
        "17.4. Lawful Recovery Procedures",
        `The renter acknowledges that being unreachable for twenty-four (24) consecutive hours may trigger ${COMPANY}’s review of the vehicle’s security and the initiation of recovery procedures when justified by the circumstances. Any vehicle pullout or recovery must be conducted peacefully and in accordance with applicable Philippine laws. Nothing in these Terms and Conditions authorizes ${COMPANY}, its representatives, or its recovery agents to use unlawful force, threats, or unauthorized entry. The company shall pursue appropriate legal procedures where necessary to recover the vehicle.`,
        "17.5. Other Grounds for Recovery",
        `${COMPANY} may also initiate lawful recovery procedures if the renter:`,
        {
          list: [
            "a. Fails to return the vehicle after the agreed rental period without an approved extension.",
            "b. Fails to pay required rental fees or approved extension charges.",
            "c. Provides materially false information during the booking process.",
            "d. Transfers the vehicle to an unauthorized person.",
            "e. Disables or tampers with tracking or security equipment.",
            "f. Uses or retains the vehicle in circumstances that provide reasonable grounds to suspect unlawful activity or a serious risk to the vehicle.",
          ],
        },
        "All recovery actions must comply with applicable law.",
      ],
    },
    {
      title: "18. Privacy and Personal Information",
      body: [
        `18.1. ${COMPANY} may collect and process customer information reasonably necessary for reservations, identity verification, payment processing, vehicle turnover and return, customer service, legal compliance, and dispute resolution.`,
        "18.2. Personal information shall be handled in accordance with the company’s privacy notice and applicable Philippine data protection laws.",
        `18.3. Customers may contact ${COMPANY} to inquire about the handling of their personal information or to exercise applicable data privacy rights.`,
      ],
    },
    {
      title: "19. Force Majeure and Unforeseen Events",
      body: [
        "19.1. Neither party shall be held responsible for a failure to perform an obligation to the extent that performance is prevented by circumstances beyond reasonable control, subject to applicable law.",
        "19.2. The affected party must notify the other party as soon as reasonably practicable.",
        "19.3. The parties shall make reasonable efforts to agree on an appropriate solution, including rescheduling, alternative arrangements, or any refund required under the rental agreement or applicable law.",
      ],
    },
    {
      title: "20. Disputes and Governing Law",
      body: [
        "20.1. These Terms and Conditions shall be governed by the laws of the Republic of the Philippines.",
        "20.2. The parties shall make reasonable efforts to resolve disputes through good-faith communication and negotiation.",
        "20.3. If a dispute cannot be resolved amicably, either party may pursue the remedies available under applicable Philippine law before the appropriate authority or court.",
      ],
    },
    {
      title: "21. General Provisions",
      body: [
        "21.1. These Terms and Conditions must be read together with the customer’s booking confirmation, applicable quotation, and signed rental agreement.",
        "21.2. If a provision is found unenforceable, the remaining provisions shall remain effective to the extent permitted by law.",
        "21.3. Any amendment or special arrangement must be confirmed in writing by the authorized parties.",
        "21.4. Nothing in these Terms and Conditions shall be interpreted as removing rights or remedies that cannot lawfully be waived under Philippine law.",
      ],
    },
    {
      title: "22. Customer Acknowledgment and Acceptance",
      body: [
        "By making a reservation, paying the applicable booking amount, signing the rental agreement, or accepting the vehicle, the customer confirms that they have read, understood, and agreed to these Terms and Conditions. The customer specifically acknowledges the following policies:",
        {
          list: [
            "Short-term rental with a 20% down payment: The down payment is non-refundable if the customer cancels, subject to applicable law.",
            "Short-term rental paid in full upon booking: A cancellation fee equivalent to 20% of the total rental amount applies if the customer cancels. The remaining 80% is refundable, subject to the agreed terms and applicable law.",
            "No-show: All payments made for the reservation are non-refundable, subject to applicable law.",
            "Rental of one month or longer: A security deposit equivalent to one month of the agreed rental fee is required.",
            "Vehicle damage, unpaid charges, and missing accessories: The customer may be held responsible for legitimate, documented charges where permitted by the rental agreement and applicable law.",
            `Unreachable renter: If the renter becomes unreachable for twenty-four (24) consecutive hours and reasonable grounds exist to believe that the vehicle is at risk, ${COMPANY} may initiate lawful vehicle recovery procedures, including arranging for the vehicle’s pullout where legally authorized.`,
          ],
        },
      ],
    },
  ],
};
