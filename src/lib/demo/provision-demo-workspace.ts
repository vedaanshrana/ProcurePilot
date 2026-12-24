import * as crypto from 'crypto';
import { prisma, withTenantContext } from '@/lib/db';
import { executeImport, createPrismaExecutor } from '@/lib/catalogue/importer';

/**
 * Ensures shared reference data (canonical BIS catalogue, suppliers, and GST tax rules)
 * is populated in the database. Runs once when the database is empty.
 */
async function ensureSharedReferenceData() {
  const [productCount, taxCount] = await Promise.all([
    prisma.canonicalProduct.count(),
    prisma.taxRateRule.count(),
  ]);

  if (productCount === 0) {
    const db = createPrismaExecutor(prisma);
    await executeImport('__EMBEDDED__', db, {
      batchNumber: `AUTO-SEED-${Date.now()}`,
    });
  }

  if (taxCount === 0) {
    await prisma.taxRateRule.upsert({
      where: { id: '00000000-0000-0000-0000-000000000002' },
      update: {},
      create: {
        id: '00000000-0000-0000-0000-000000000002',
        hsnSacCode: '2523',
        description: 'Portland cement, aluminous cement, slag cement and similar hydraulic cements (Post-Rationalisation)',
        cgstRate: 9.0,
        sgstRate: 9.0,
        igstRate: 18.0,
        effectiveFrom: new Date('2025-09-22'),
        effectiveTo: null,
        sourceCitation: 'PIB PRID 2163560 / GST Council 54th Meeting Rationalisation',
        isActive: true,
      },
    });

    await prisma.taxRateRule.upsert({
      where: { id: '00000000-0000-0000-0000-000000000003' },
      update: {},
      create: {
        id: '00000000-0000-0000-0000-000000000003',
        hsnSacCode: '7214',
        description: 'Bars and rods of iron or non-alloy steel (TMT Reinforcement Steel)',
        cgstRate: 9.0,
        sgstRate: 9.0,
        igstRate: 18.0,
        effectiveFrom: new Date('2017-07-01'),
        effectiveTo: null,
        sourceCitation: 'Notification No. 1/2017-Central Tax (Rate)',
        isActive: true,
      },
    });
  }
}

/**
 * Lazily removes expired ephemeral demo workspaces older than 24 hours
 * that no longer have active sessions.
 */
async function cleanupExpiredDemoWorkspaces() {
  try {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await prisma.workspace.deleteMany({
      where: {
        slug: { startsWith: 'demo-' },
        createdAt: { lt: cutoff },
        sessions: {
          none: {
            expiresAt: { gt: new Date() },
          },
        },
      },
    });
  } catch {
    // Best-effort cleanup; never block demo login
  }
}

/**
 * Provisions a fresh, isolated ephemeral workspace for a single demo login session,
 * pre-populated with realistic requests, quotations, a confirmed PO, milestones,
 * and an exception. Any mutations made by the user stay isolated to this session
 * and disappear upon signing in again.
 */
export async function provisionDemoSessionWorkspace(userId: string) {
  await ensureSharedReferenceData();
  void cleanupExpiredDemoWorkspaces();

  const suffix = crypto.randomBytes(6).toString('hex');
  const workspace = await prisma.workspace.create({
    data: {
      name: 'Concrete & Co.',
      slug: `demo-${suffix}`,
      businessType: 'Contractor / Builder',
      serviceArea: 'Delhi NCR · 2 sites',
      isSandbox: true,
    },
  });

  const ownerRole = await withTenantContext(workspace.id, async (tx) => {
    const role = await tx.workspaceRole.create({
      data: {
        workspaceId: workspace.id,
        name: 'OWNER',
        description: 'Workspace Owner with full administrative, financial and operational authority',
        approvalLimitAmount: 10000000.0,
        canCreateRequests: true,
        canApproveQuotes: true,
        canManageSettings: true,
        canRecordReceipts: true,
      },
    });

    await tx.workspaceMembership.create({
      data: {
        workspaceId: workspace.id,
        userId,
        roleId: role.id,
        isDefault: false,
      },
    });

    await tx.workspaceRuleProfile.create({
      data: {
        workspaceId: workspace.id,
        categories: ['TMT Steel', 'Cement'],
        requestSource: 'Site engineer / project manager',
        sourcingStrategy: 'Total delivered cost and delivery reliability',
        competitiveThreshold: 50000.0,
        maxVendorsPerRfq: 3,
        callWindowStart: '10:00',
        callWindowEnd: '18:00',
        callLanguage: 'hi-IN',
        maxRetries: 2,
        autoRetryUnanswered: true,
        autoClarifyMissing: true,
        allowSubstitutions: false,
        status: 'ACTIVE',
      },
    });

    const defaultProject = await tx.project.create({
      data: {
        workspaceId: workspace.id,
        name: 'DLF Phase V Commercial Towers',
        code: 'DLF-PH5',
        description: 'Multi-tower commercial development, Golf Course Road, Gurugram',
        status: 'ACTIVE',
      },
    });

    const siteA = await tx.projectSite.create({
      data: {
        workspaceId: workspace.id,
        projectId: defaultProject.id,
        siteName: 'Site A — Gurugram',
        pinCode: '122018',
        city: 'Gurugram',
        address: 'Plot 42, Sector 29, Gurugram, Haryana',
        gateTimings: '08:00 AM - 07:00 PM',
        unloadingRestrictions: 'Heavy trailer allowed after 10:00 PM; crane required for 32mm rebar.',
        isDefault: true,
        isActive: true,
      },
    });

    await tx.projectSite.create({
      data: {
        workspaceId: workspace.id,
        projectId: defaultProject.id,
        siteName: 'Site B — Noida Expressway',
        pinCode: '201304',
        city: 'Noida',
        address: 'Sector 135 Commercial Plot, Noida, UP',
        gateTimings: '07:00 AM - 08:00 PM',
        isDefault: false,
        isActive: true,
      },
    });

    // Sample Procurement Requests
    const req1 = await tx.procurementRequest.create({
      data: {
        workspaceId: workspace.id,
        siteId: siteA.id,
        requestCode: 'PP-REQ-0001',
        materialCategoryId: 'tmt_rebar',
        canonicalProductId: 'CP-TMT-500D-12MM',
        targetGrade: 'Fe 500D',
        targetDiameterMm: 12.0,
        quantityValue: 25.0,
        quantityUnit: 'TONNES',
        requestStatus: 'MATCHED_VERIFIED',
        derivedCalculations: {
          theoreticalMassKgPerM: 0.888,
          standardLengthM: 12,
          massPerBarKg: 10.656,
          barsPerTonne: 93.84,
          totalPieces: 2346,
          weighbridgeRequired: true,
        },
        buyerNotes: 'Phase 2 Foundation raft reinforcement. Delivery required in 24t flatbed trailer.',
        createdByUserId: userId,
      },
    });

    const req2 = await tx.procurementRequest.create({
      data: {
        workspaceId: workspace.id,
        siteId: siteA.id,
        requestCode: 'PP-REQ-0002',
        materialCategoryId: 'cement',
        canonicalProductId: 'CP-CEM-OPC-53',
        targetGrade: 'OPC 53',
        quantityValue: 500.0,
        quantityUnit: 'BAGS',
        requestStatus: 'MATCHED_VERIFIED',
        derivedCalculations: {
          bagsPerTonne: 20,
          totalMetricTonnes: 25.0,
          bagWeightKg: 50,
          standard: 'IS 269:2015',
        },
        buyerNotes: 'Structural column pour. Fresh batch with manufacturer test certificate required.',
        createdByUserId: userId,
      },
    });

    await tx.procurementRequest.create({
      data: {
        workspaceId: workspace.id,
        siteId: siteA.id,
        requestCode: 'PP-REQ-0003',
        materialCategoryId: 'tmt_rebar',
        canonicalProductId: 'CP-TMT-500D-16MM',
        targetGrade: 'Fe 500D',
        targetDiameterMm: 16.0,
        quantityValue: 40.0,
        quantityUnit: 'TONNES',
        requestStatus: 'MATCHED_VERIFIED',
        derivedCalculations: {
          theoreticalMassKgPerM: 1.578,
          standardLengthM: 12,
          massPerBarKg: 18.936,
          barsPerTonne: 52.81,
          totalPieces: 2112,
          weighbridgeRequired: true,
        },
        buyerNotes: 'Main vertical column reinforcement bars. Staggered delivery schedule.',
        createdByUserId: userId,
      },
    });

    // Sample Quotations
    await tx.quotation.create({
      data: {
        workspaceId: workspace.id,
        procurementRequestId: req1.id,
        supplierId: 'SUP-TATA-DEALER-NCR',
        quotationReference: 'QUO-PP-0001-01',
        source: 'MANUAL_ENTRY',
        materialSpecification: 'Tata Tiscon 12mm Fe 500D TMT Rebar (IS 1786:2008)',
        canonicalProductId: 'CP-TMT-500D-12MM',
        brand: 'Tata Tiscon',
        grade: 'Fe 500D',
        diameterMm: 12.0,
        quantityValue: 25.0,
        quantityUnit: 'TONNES',
        quotedBaseRate: 54500.0,
        gstRate: 18.0,
        gstType: 'CGST_SGST',
        freightCharges: 12500.0,
        unloadingCharges: 2500.0,
        otherCharges: 0.0,
        totalDeliveredAmount: 1622750.0,
        leadTimeDays: 2,
        deliveryEta: '2 business days from order confirmation',
        paymentTerms: '30-day corporate trade credit upon delivery & weighment verification',
        validityDays: 7,
        status: 'PENDING_REVIEW',
        isComparable: true,
        reviewNotes: 'Demo fixture · Full delivered breakdown with 30-day credit facility.',
      },
    });

    await tx.quotation.create({
      data: {
        workspaceId: workspace.id,
        procurementRequestId: req1.id,
        supplierId: 'SUP-INFRA-MKT',
        quotationReference: 'QUO-PP-0001-02',
        source: 'MANUAL_ENTRY',
        materialSpecification: 'JSW Neosteel 12mm Fe 500D TMT Rebar (IS 1786:2008)',
        canonicalProductId: 'CP-TMT-500D-12MM',
        brand: 'JSW Neosteel',
        grade: 'Fe 500D',
        diameterMm: 12.0,
        quantityValue: 25.0,
        quantityUnit: 'TONNES',
        quotedBaseRate: 53800.0,
        gstRate: 18.0,
        gstType: 'CGST_SGST',
        freightCharges: 15000.0,
        unloadingCharges: 0.0,
        otherCharges: 0.0,
        totalDeliveredAmount: 1602100.0,
        leadTimeDays: 3,
        deliveryEta: '3 business days from order confirmation',
        paymentTerms: '100% advance RTGS prior to truck dispatch',
        validityDays: 5,
        status: 'PENDING_REVIEW',
        isComparable: true,
        reviewNotes: 'Demo fixture · Lower landed price (-₹20,650); requires upfront payment.',
      },
    });

    const quoteCement = await tx.quotation.create({
      data: {
        workspaceId: workspace.id,
        procurementRequestId: req2.id,
        supplierId: 'SUP-ULTRATECH-DEALER-MUMBAI',
        quotationReference: 'QUO-PP-0002-01',
        source: 'MANUAL_ENTRY',
        materialSpecification: 'UltraTech OPC 53 Grade Cement (50kg Bag, IS 269:2015)',
        canonicalProductId: 'CP-CEM-OPC-53',
        brand: 'UltraTech Cement',
        grade: 'OPC 53',
        quantityValue: 500.0,
        quantityUnit: 'BAGS',
        quotedBaseRate: 380.0,
        gstRate: 18.0,
        gstType: 'CGST_SGST',
        freightCharges: 5000.0,
        unloadingCharges: 2500.0,
        otherCharges: 0.0,
        totalDeliveredAmount: 231700.0,
        leadTimeDays: 1,
        deliveryEta: 'Next day morning delivery (09:00 AM)',
        paymentTerms: '15-day commercial trade credit',
        validityDays: 7,
        status: 'APPROVED',
        isComparable: true,
        reviewNotes: 'Demo fixture · Approved baseline for foundation casting batch.',
      },
    });

    // Approval, Allocation & Purchase Order
    const approval = await tx.approval.create({
      data: {
        workspaceId: workspace.id,
        requestCode: 'PP-REQ-0002',
        approvedByUserId: userId,
        totalApprovedQuantity: 500.0,
        quantityUnit: 'BAGS',
        totalApprovedAmount: 231700.0,
        approvedSpecifications: {
          product: 'UltraTech OPC 53 Grade Cement',
          standard: 'IS 269:2015',
          packaging: '50kg HDPE laminated bag',
        },
        approvalStatus: 'APPROVED',
      },
    });

    const allocation = await tx.approvalAllocation.create({
      data: {
        approvalId: approval.id,
        workspaceId: workspace.id,
        quotationReference: 'QUO-PP-0002-01',
        supplierName: 'Shree Balaji Building Materials (UltraTech Authorized Stockist)',
        allocatedQuantity: 500.0,
        allocatedPayableAmount: 231700.0,
        allocatedTermsSnapshot: {
          quotationId: quoteCement.id,
          quotationReference: 'QUO-PP-0002-01',
          supplierName: 'Shree Balaji Building Materials (UltraTech Authorized Stockist)',
          baseRate: 380.0,
          gstRate: 18.0,
          freightCharges: 5000.0,
          unloadingCharges: 2500.0,
          totalDeliveredAmount: 231700.0,
          deliverySite: 'Site A — Gurugram',
          paymentTerms: '15-day commercial trade credit',
        },
      },
    });

    const approvedTerms = {
      poNumber: 'PO-0261',
      quotationReference: 'QUO-PP-0002-01',
      supplierName: 'Shree Balaji Building Materials (UltraTech Authorized Stockist)',
      specification: 'UltraTech OPC 53 Grade Cement (50kg Bag, IS 269:2015)',
      quantityValue: 500.0,
      quantityUnit: 'BAGS',
      totalDeliveredAmount: 231700.0,
      paymentTerms: '15-day commercial trade credit',
      deliveryEta: 'Immediate dispatch',
      deliverySite: {
        siteId: siteA.id,
        siteName: siteA.siteName,
        city: siteA.city,
        pinCode: siteA.pinCode,
      },
    };
    const poChecksum = crypto.createHash('sha256').update(JSON.stringify(approvedTerms)).digest('hex');

    const po = await tx.purchaseOrder.create({
      data: {
        workspaceId: workspace.id,
        poNumber: 'PO-0261',
        approvalAllocationId: allocation.id,
        idempotencyKey: `PO-ALLOC-${quoteCement.id}`,
        approvedTermsSnapshot: approvedTerms,
        consistencyChecksum: poChecksum,
        poStatus: 'CONFIRMED',
      },
    });

    await tx.deliveryMilestone.createMany({
      data: [
        {
          workspaceId: workspace.id,
          purchaseOrderId: po.id,
          milestoneCode: 'MS-DISPATCH',
          milestoneTitle: 'Plant Dispatch & E-Way Bill Verified',
          milestoneStatus: 'ACHIEVED',
          targetDate: new Date(Date.now() - 4 * 3600 * 1000),
          actualDate: new Date(Date.now() - 3 * 3600 * 1000),
          quantityDelivered: 500.0,
          unit: 'BAGS',
          notes: 'Dispatched from Panipat mixing terminal via Vehicle HR-55-AB-1234.',
          recordedByUserId: userId,
        },
        {
          workspaceId: workspace.id,
          purchaseOrderId: po.id,
          milestoneCode: 'MS-GATE-ENTRY',
          milestoneTitle: 'Site Gate Entry & Weighbridge Reconciled',
          milestoneStatus: 'PENDING',
          targetDate: new Date(Date.now() + 12 * 3600 * 1000),
          unit: 'BAGS',
          notes: 'Awaiting site arrival at Sector 29 Gurugram yard.',
        },
      ],
    });

    await tx.procurementException.create({
      data: {
        workspaceId: workspace.id,
        exceptionCode: 'EX-2026-001',
        exceptionType: 'DELAYED_DELIVERY',
        severity: 'MEDIUM',
        status: 'OPEN',
        title: 'Transit delay due to regional commercial vehicle restrictions on NH-48',
        description:
          'Delivery truck HR-55-AB-1234 carrying 500 bags of UltraTech OPC 53 cement for PO-0261 was held at the border checkpoint due to peak-hour HCV entry restrictions.',
        relatedEntityType: 'PURCHASE_ORDER',
        relatedEntityId: po.id,
        relatedCode: 'PO-0261',
        assignedUserId: userId,
        resolutionAction: 'Adjusted site casting window from 10:00 AM to 14:00 PM.',
        resolutionNotes: 'Site engineer notified. Pouring crew rescheduled without cost overrun.',
      },
    });

    return role;
  });

  return { workspace, role: ownerRole };
}
