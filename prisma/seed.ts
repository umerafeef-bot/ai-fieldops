/**
 * Development seed for AI FieldOps.
 *
 * Two properties matter here:
 *
 *  1. Idempotent. Every row uses a deterministic id and `upsert`, so running
 *     `npm run db:seed` repeatedly converges rather than accumulating duplicates
 *     or failing on unique constraints. Deterministic ids also let tests and
 *     documentation reference specific records by name.
 *
 *  2. Operationally realistic. The fixtures span the whole request lifecycle —
 *     waiting in queue, assigned, in progress, completed with feedback — because
 *     a dispatch board and an analytics dashboard cannot be judged against three
 *     identical rows. Timestamps are relative to now so SLA and response-time
 *     figures are meaningful whenever the seed runs.
 *
 * This is development data. It is never loaded in production: the guard below
 * refuses to run against NODE_ENV=production.
 */
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/lib/auth/password';
import { DEFAULT_SLA_MINUTES, PRIORITY_ORDER, priorityRank } from '../src/lib/domain/priority';

const prisma = new PrismaClient();

const ORG_ID = 'org_northwind';
const SHARED_DEV_PASSWORD = 'FieldOps-Dev-2026';

const now = Date.now();
const minutesAgo = (n: number): Date => new Date(now - n * 60_000);
const minutesFromNow = (n: number): Date => new Date(now + n * 60_000);

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed a production database.');
  }

  console.log('Seeding AI FieldOps development data…\n');

  const passwordHash = await hashPassword(SHARED_DEV_PASSWORD);

  // ---------------------------------------------------------------- organisation
  const org = await prisma.organization.upsert({
    where: { id: ORG_ID },
    create: {
      id: ORG_ID,
      name: 'Northwind Facilities',
      slug: 'northwind',
      timezone: 'Europe/London',
      settings: { businessHours: { start: '08:00', end: '18:00' }, weekendCover: false },
    },
    update: { name: 'Northwind Facilities' },
  });
  console.log(`  organisation  ${org.name} (/${org.slug})`);

  // ------------------------------------------------------------------ SLA policy
  for (const priority of PRIORITY_ORDER) {
    const target = DEFAULT_SLA_MINUTES[priority];
    await prisma.slaPolicy.upsert({
      where: { organizationId_priority: { organizationId: ORG_ID, priority } },
      create: {
        organizationId: ORG_ID,
        priority,
        respondWithinMinutes: target.respondWithin,
        resolveWithinMinutes: target.resolveWithin,
      },
      update: {
        respondWithinMinutes: target.respondWithin,
        resolveWithinMinutes: target.resolveWithin,
      },
    });
  }
  console.log(`  SLA policies  ${PRIORITY_ORDER.length} priorities`);

  // ------------------------------------------------------------ skill catalogue
  const skills = [
    ['hvac-diagnostics', 'HVAC diagnostics', 'Fault-finding on air handling and split systems'],
    ['refrigeration', 'Refrigeration', 'Cold rooms, display cabinets and cellar cooling'],
    ['electrical-lv', 'Electrical (LV)', 'Low-voltage distribution, lighting and small power'],
    ['electrical-hv', 'Electrical (HV)', 'High-voltage switchgear — requires current authorisation'],
    ['plumbing', 'Plumbing', 'Domestic and commercial water services'],
    ['boiler-certified', 'Boiler (certified)', 'Gas-safe registered boiler work'],
    ['access-control', 'Access control', 'Door entry, readers and locking hardware'],
    ['fire-safety', 'Fire safety', 'Alarm panels, emergency lighting and extinguishers'],
    ['general-maintenance', 'General maintenance', 'Fabric repairs and non-specialist tasks'],
  ] as const;

  for (const [key, name, description] of skills) {
    await prisma.skill.upsert({
      where: { organizationId_key: { organizationId: ORG_ID, key } },
      create: { id: `skill_${key}`, organizationId: ORG_ID, key, name, description },
      update: { name, description },
    });
  }
  console.log(`  skills        ${skills.length} in catalogue`);

  // ------------------------------------------------------------------- people
  type SeedUser = {
    id: string;
    email: string;
    name: string;
    role: 'ADMIN' | 'MANAGER' | 'TECHNICIAN' | 'CUSTOMER';
    phone?: string;
  };

  const users: readonly SeedUser[] = [
    { id: 'user_admin', email: 'admin@northwind.test', name: 'Amara Osei', role: 'ADMIN' },
    { id: 'user_manager', email: 'manager@northwind.test', name: 'Ravi Sharma', role: 'MANAGER' },
    { id: 'user_tech_lena', email: 'lena@northwind.test', name: 'Lena Fischer', role: 'TECHNICIAN', phone: '+44 7700 900101' },
    { id: 'user_tech_marcus', email: 'marcus@northwind.test', name: 'Marcus Bell', role: 'TECHNICIAN', phone: '+44 7700 900102' },
    { id: 'user_tech_priya', email: 'priya@northwind.test', name: 'Priya Nair', role: 'TECHNICIAN', phone: '+44 7700 900103' },
    { id: 'user_cust_tom', email: 'tom@harbourpoint.test', name: 'Tom Whitfield', role: 'CUSTOMER' },
    { id: 'user_cust_sofia', email: 'sofia@valemedical.test', name: 'Sofia Marchetti', role: 'CUSTOMER' },
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { id: user.id },
      create: {
        id: user.id,
        organizationId: ORG_ID,
        // Lowercased on write; a CHECK constraint enforces it at the database level too.
        email: user.email.toLowerCase(),
        name: user.name,
        phone: user.phone ?? null,
        role: user.role,
        status: 'ACTIVE',
        passwordHash,
        emailVerifiedAt: minutesAgo(60 * 24 * 30),
      },
      update: { name: user.name, role: user.role, status: 'ACTIVE', passwordHash },
    });
  }
  console.log(`  users         ${users.length} (1 admin, 1 manager, 3 technicians, 2 customers)`);

  // -------------------------------------------------------------- technicians
  const technicians = [
    {
      id: 'tech_lena',
      userId: 'user_tech_lena',
      employeeCode: 'NW-T-001',
      availability: 'AVAILABLE' as const,
      maxConcurrentJobs: 3,
      skills: [['hvac-diagnostics', 5], ['refrigeration', 5], ['general-maintenance', 3]] as const,
    },
    {
      id: 'tech_marcus',
      userId: 'user_tech_marcus',
      employeeCode: 'NW-T-002',
      availability: 'BUSY' as const,
      maxConcurrentJobs: 2,
      skills: [['electrical-lv', 5], ['electrical-hv', 4], ['access-control', 4], ['fire-safety', 3]] as const,
    },
    {
      id: 'tech_priya',
      userId: 'user_tech_priya',
      employeeCode: 'NW-T-003',
      availability: 'AVAILABLE' as const,
      maxConcurrentJobs: 4,
      skills: [['plumbing', 5], ['boiler-certified', 5], ['general-maintenance', 4]] as const,
    },
  ];

  for (const tech of technicians) {
    await prisma.technician.upsert({
      where: { id: tech.id },
      create: {
        id: tech.id,
        organizationId: ORG_ID,
        userId: tech.userId,
        employeeCode: tech.employeeCode,
        availability: tech.availability,
        maxConcurrentJobs: tech.maxConcurrentJobs,
      },
      update: { availability: tech.availability, maxConcurrentJobs: tech.maxConcurrentJobs },
    });

    for (const [skillKey, proficiency] of tech.skills) {
      await prisma.technicianSkill.upsert({
        where: { technicianId_skillId: { technicianId: tech.id, skillId: `skill_${skillKey}` } },
        create: { technicianId: tech.id, skillId: `skill_${skillKey}`, proficiency },
        update: { proficiency },
      });
    }
  }
  console.log(`  technicians   ${technicians.length} with skill profiles`);

  // ---------------------------------------------------------------- customers
  const customers = [
    {
      id: 'cust_harbourpoint',
      userId: 'user_cust_tom',
      name: 'Tom Whitfield',
      companyName: 'Harbour Point Retail',
      email: 'tom@harbourpoint.test',
      phone: '+44 20 7946 0011',
      addressLine1: 'Unit 4, Harbour Point',
      city: 'Bristol',
      postalCode: 'BS1 5TY',
      country: 'GB',
      latitude: 51.4498,
      longitude: -2.5975,
    },
    {
      id: 'cust_valemedical',
      userId: 'user_cust_sofia',
      name: 'Sofia Marchetti',
      companyName: 'Vale Medical Centre',
      email: 'sofia@valemedical.test',
      phone: '+44 20 7946 0022',
      addressLine1: '18 Vale Road',
      city: 'Bath',
      postalCode: 'BA2 3JQ',
      country: 'GB',
      latitude: 51.3811,
      longitude: -2.3590,
    },
  ];

  for (const customer of customers) {
    await prisma.customer.upsert({
      where: { id: customer.id },
      create: { ...customer, organizationId: ORG_ID },
      update: { name: customer.name, companyName: customer.companyName },
    });
  }
  console.log(`  customers     ${customers.length}`);

  // ---------------------------------------------------- requests, jobs, queue
  //
  // Deliberately spread across the lifecycle so every screen has a truthful
  // rendering: two waiting in queue (one critical, one low), one assigned and
  // accepted, one in progress, one completed with feedback.

  type SeedRequest = {
    id: string;
    reference: string;
    customerId: string;
    title: string;
    description: string;
    category: string;
    priority: (typeof PRIORITY_ORDER)[number];
    status: 'SUBMITTED' | 'TRIAGED' | 'QUEUED' | 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED';
    submittedMinutesAgo: number;
    estimatedDurationMinutes: number;
    requiredSkills: readonly string[];
    queue?: { sequence: number; state: 'WAITING' };
    job?: {
      id: string;
      reference: string;
      technicianId: string;
      status: 'ACCEPTED' | 'IN_PROGRESS' | 'COMPLETED';
      acceptedMinutesAgo?: number;
      startedMinutesAgo?: number;
      completedMinutesAgo?: number;
      workedMinutes?: number;
      resolutionNotes?: string;
    };
    feedback?: { rating: number; comment: string };
  };

  const requests: readonly SeedRequest[] = [
    {
      id: 'req_coldstore',
      reference: 'SR-000001',
      customerId: 'cust_harbourpoint',
      title: 'Cold store holding +9°C, stock at risk',
      description:
        'Walk-in cold store has been climbing since yesterday evening and now reads +9°C against a +2°C setpoint. Condenser fan is running but the unit is not pulling down. Roughly £4,000 of chilled stock is affected and we have had to move what we can to the display cabinets.',
      category: 'Refrigeration',
      priority: 'CRITICAL',
      status: 'QUEUED',
      submittedMinutesAgo: 22,
      estimatedDurationMinutes: 120,
      requiredSkills: ['refrigeration', 'hvac-diagnostics'],
      queue: { sequence: 1, state: 'WAITING' },
    },
    {
      id: 'req_distboard',
      reference: 'SR-000002',
      customerId: 'cust_valemedical',
      title: 'Main distribution board tripping repeatedly',
      description:
        'The board serving the west consulting rooms has tripped four times since Monday. Resetting restores power for a few hours. Two rooms are currently out of use and clinics are being relocated.',
      category: 'Electrical',
      priority: 'URGENT',
      status: 'QUEUED',
      submittedMinutesAgo: 95,
      estimatedDurationMinutes: 180,
      requiredSkills: ['electrical-lv'],
      queue: { sequence: 2, state: 'WAITING' },
    },
    {
      id: 'req_boiler',
      reference: 'SR-000003',
      customerId: 'cust_valemedical',
      title: 'No hot water in treatment rooms 3 and 4',
      description:
        'Hot water stopped overnight in two treatment rooms. Boiler pressure gauge reads low. Cold supply is unaffected.',
      category: 'Plumbing',
      priority: 'HIGH',
      status: 'ASSIGNED',
      submittedMinutesAgo: 300,
      estimatedDurationMinutes: 90,
      requiredSkills: ['boiler-certified', 'plumbing'],
      job: {
        id: 'job_boiler',
        reference: 'JOB-000001',
        technicianId: 'tech_priya',
        status: 'ACCEPTED',
        acceptedMinutesAgo: 240,
      },
    },
    {
      id: 'req_doorentry',
      reference: 'SR-000004',
      customerId: 'cust_harbourpoint',
      title: 'Staff entrance reader not accepting cards',
      description:
        'The reader on the staff entrance rejects all cards. Staff are using the front doors, which is not ideal for a stock area.',
      category: 'Access control',
      priority: 'NORMAL',
      status: 'IN_PROGRESS',
      submittedMinutesAgo: 480,
      estimatedDurationMinutes: 60,
      requiredSkills: ['access-control', 'electrical-lv'],
      job: {
        id: 'job_doorentry',
        reference: 'JOB-000002',
        technicianId: 'tech_marcus',
        status: 'IN_PROGRESS',
        acceptedMinutesAgo: 420,
        startedMinutesAgo: 55,
      },
    },
    {
      id: 'req_aircon',
      reference: 'SR-000005',
      customerId: 'cust_harbourpoint',
      title: 'Office air conditioning noisy and underperforming',
      description:
        'The split unit in the first-floor office rattles loudly and is not cooling well. It was serviced about eighteen months ago.',
      category: 'HVAC',
      priority: 'NORMAL',
      status: 'COMPLETED',
      submittedMinutesAgo: 60 * 52,
      estimatedDurationMinutes: 120,
      requiredSkills: ['hvac-diagnostics'],
      job: {
        id: 'job_aircon',
        reference: 'JOB-000003',
        technicianId: 'tech_lena',
        status: 'COMPLETED',
        acceptedMinutesAgo: 60 * 50,
        startedMinutesAgo: 60 * 27,
        completedMinutesAgo: 60 * 25,
        workedMinutes: 105,
        resolutionNotes:
          'Fan bearing worn and filters heavily blocked. Replaced bearing assembly, fitted new filter set, cleaned coil and re-gassed to spec. Ran for 20 minutes and confirmed 8°C differential across the coil. Noise gone.',
      },
      feedback: {
        rating: 5,
        comment: 'Arrived when promised, explained the fault clearly and left the office tidy.',
      },
    },
    {
      id: 'req_lighting',
      reference: 'SR-000006',
      customerId: 'cust_valemedical',
      title: 'Two emergency lights showing fault on monthly test',
      description:
        'Monthly flick test flagged two emergency lights in the rear corridor as failed. Not urgent but needs closing out before the next inspection.',
      category: 'Fire safety',
      priority: 'LOW',
      status: 'QUEUED',
      submittedMinutesAgo: 60 * 30,
      estimatedDurationMinutes: 45,
      requiredSkills: ['fire-safety', 'electrical-lv'],
      queue: { sequence: 3, state: 'WAITING' },
    },
  ];

  for (const request of requests) {
    const sla = DEFAULT_SLA_MINUTES[request.priority];
    const submittedAt = minutesAgo(request.submittedMinutesAgo);

    await prisma.serviceRequest.upsert({
      where: { id: request.id },
      create: {
        id: request.id,
        organizationId: ORG_ID,
        customerId: request.customerId,
        reference: request.reference,
        createdById: null,
        title: request.title,
        description: request.description,
        category: request.category,
        priority: request.priority,
        status: request.status,
        triageConfirmed: true,
        estimatedDurationMinutes: request.estimatedDurationMinutes,
        submittedAt,
        triagedAt: new Date(submittedAt.getTime() + 60_000),
        respondBy: new Date(submittedAt.getTime() + sla.respondWithin * 60_000),
        resolveBy: new Date(submittedAt.getTime() + sla.resolveWithin * 60_000),
        respondedAt: request.job ? minutesAgo(request.job.acceptedMinutesAgo ?? 0) : null,
        completedAt:
          request.job?.completedMinutesAgo !== undefined
            ? minutesAgo(request.job.completedMinutesAgo)
            : null,
      },
      update: { status: request.status, priority: request.priority },
    });

    for (const skillKey of request.requiredSkills) {
      await prisma.serviceRequestSkill.upsert({
        where: {
          serviceRequestId_skillId: {
            serviceRequestId: request.id,
            skillId: `skill_${skillKey}`,
          },
        },
        create: {
          serviceRequestId: request.id,
          skillId: `skill_${skillKey}`,
          source: 'AI',
          weight: 1,
        },
        update: {},
      });
    }

    if (request.queue) {
      await prisma.queueItem.upsert({
        where: { serviceRequestId: request.id },
        create: {
          organizationId: ORG_ID,
          serviceRequestId: request.id,
          state: request.queue.state,
          priorityRank: priorityRank(request.priority),
          sequence: request.queue.sequence,
          enqueuedAt: submittedAt,
        },
        update: { priorityRank: priorityRank(request.priority), state: request.queue.state },
      });
    }

    if (request.job) {
      const job = request.job;
      await prisma.job.upsert({
        where: { id: job.id },
        create: {
          id: job.id,
          organizationId: ORG_ID,
          serviceRequestId: request.id,
          technicianId: job.technicianId,
          reference: job.reference,
          status: job.status,
          assignedAt: job.acceptedMinutesAgo !== undefined ? minutesAgo(job.acceptedMinutesAgo + 5) : null,
          acceptedAt: job.acceptedMinutesAgo !== undefined ? minutesAgo(job.acceptedMinutesAgo) : null,
          startedAt: job.startedMinutesAgo !== undefined ? minutesAgo(job.startedMinutesAgo) : null,
          completedAt: job.completedMinutesAgo !== undefined ? minutesAgo(job.completedMinutesAgo) : null,
          workedMinutes: job.workedMinutes ?? null,
          resolutionNotes: job.resolutionNotes ?? null,
          scheduledFor: job.status === 'ACCEPTED' ? minutesFromNow(90) : null,
        },
        update: { status: job.status },
      });
    }

    if (request.feedback) {
      await prisma.feedback.upsert({
        where: { serviceRequestId: request.id },
        create: {
          organizationId: ORG_ID,
          serviceRequestId: request.id,
          customerId: request.customerId,
          rating: request.feedback.rating,
          comment: request.feedback.comment,
        },
        update: { rating: request.feedback.rating },
      });
    }
  }

  // Parts and notes on the completed job, so the job detail view has real content.
  await prisma.jobPart.deleteMany({ where: { jobId: 'job_aircon' } });
  await prisma.jobPart.createMany({
    data: [
      { jobId: 'job_aircon', name: 'Fan bearing assembly', sku: 'FB-2201', quantity: 1, unitCost: '48.50' },
      { jobId: 'job_aircon', name: 'Filter set (pair)', sku: 'FS-0910', quantity: 1, unitCost: '22.00' },
      { jobId: 'job_aircon', name: 'R32 refrigerant', sku: 'R32-1KG', quantity: 2, unitCost: '31.75' },
    ],
  });

  await prisma.jobNote.deleteMany({ where: { jobId: 'job_doorentry' } });
  await prisma.jobNote.createMany({
    data: [
      {
        jobId: 'job_doorentry',
        authorId: 'user_tech_marcus',
        body: 'On site. Reader powers up but does not beep on card presentation. Suspect the reader itself rather than the controller — will swap in a spare to confirm.',
        customerVisible: false,
        createdOffline: true,
        clientCreatedAt: minutesAgo(50),
      },
      {
        jobId: 'job_doorentry',
        authorId: 'user_tech_marcus',
        body: 'Confirmed faulty reader. Spare fitted and tested with three staff cards. Waiting on the customer to re-issue two cards that were never enrolled.',
        customerVisible: true,
        createdOffline: false,
      },
    ],
  });

  // Keep the reference counters ahead of the seeded data so the first real
  // submission does not collide with SR-000006 / JOB-000003.
  await prisma.organization.update({
    where: { id: ORG_ID },
    data: { requestSequence: requests.length, jobSequence: 3, queueSequence: 3 },
  });

  console.log(`  requests      ${requests.length} across the lifecycle`);
  console.log(`  queue         3 waiting (CRITICAL, URGENT, LOW)`);
  console.log(`  jobs          3 (accepted, in progress, completed)\n`);

  console.log('Sign in with any of these — all share the same password:\n');
  for (const user of users) {
    console.log(`  ${user.role.padEnd(10)} ${user.email.padEnd(28)} ${user.name}`);
  }
  console.log(`\n  password:  ${SHARED_DEV_PASSWORD}\n`);
  console.log('Development credentials only. Never reuse these anywhere real.');
}

main()
  .catch((error: unknown) => {
    console.error('\nSeed failed.');
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
