/**
 * Idempotent seed for reference data.
 *
 * It never creates administrators from hardcoded credentials: run
 * `npm run admin:create` with ADMIN_EMAIL / ADMIN_PASSWORD instead.
 */
import 'dotenv/config';
import { PrismaClient, PropertyType } from '@prisma/client';
import { getCityLayout } from '../shared/src/city';

const prisma = new PrismaClient();

const VEHICLE_MODELS = [
  { key: 'sedan', name: 'Vale Sedan', category: 'SEDAN', price: 32000, topSpeed: 48, acceleration: 7.5, handling: 1.0, seats: 4, description: 'Comfortable four-door saloon. The default city runabout.' },
  { key: 'suv', name: 'Ridge SUV', category: 'SUV', price: 46000, topSpeed: 44, acceleration: 6.5, handling: 0.85, seats: 5, description: 'High seating position and a big boot. Handles kerbs well.' },
  { key: 'sports', name: 'Vanto GT', category: 'SPORTS', price: 120000, topSpeed: 62, acceleration: 11, handling: 1.35, seats: 2, description: 'Rear-wheel drive coupe with a screaming V6.' },
  { key: 'super', name: 'Apex R', category: 'SUPER', price: 350000, topSpeed: 72, acceleration: 14, handling: 1.5, seats: 2, description: 'Track-bred hypercar. Handle with care on wet asphalt.' },
  { key: 'pickup', name: 'Haul T4', category: 'PICKUP', price: 38000, topSpeed: 42, acceleration: 6.0, handling: 0.8, seats: 3, description: 'Workhorse pickup with a usable bed.' },
  { key: 'taxi', name: 'City Cab', category: 'TAXI', price: 28000, topSpeed: 46, acceleration: 7.0, handling: 1.0, seats: 4, description: 'Yellow cab with a roof sign and meter.' },
  { key: 'van', name: 'Cargo Van', category: 'VAN', price: 42000, topSpeed: 40, acceleration: 5.6, handling: 0.75, seats: 6, description: 'Panel van for deliveries and small freight.' },
  { key: 'police', name: 'Patrol Interceptor', category: 'POLICE', price: 140000, topSpeed: 58, acceleration: 10, handling: 1.2, seats: 4, description: 'Police-spec saloon with light bar.' },
  { key: 'ambulance', name: 'Rescue Unit', category: 'EMERGENCY', price: 150000, topSpeed: 52, acceleration: 8, handling: 1.05, seats: 4, description: 'Box ambulance with sirens.' },
  { key: 'firetruck', name: 'Engine 12', category: 'EMERGENCY', price: 180000, topSpeed: 44, acceleration: 6.2, handling: 0.7, seats: 4, description: 'Heavy fire engine. Slow but unstoppable.' },
  { key: 'bus', name: 'Metro Bus', category: 'BUS', price: 160000, topSpeed: 36, acceleration: 4.5, handling: 0.6, seats: 20, description: 'City bus. 20 seats and a very long wheelbase.' },
  { key: 'truck', name: 'Haulmaster 8', category: 'TRUCK', price: 130000, topSpeed: 38, acceleration: 5.0, handling: 0.55, seats: 2, description: 'Articulated cab for cargo contracts.' },
];

const JOBS = [
  { key: 'TAXI_DRIVER', name: 'Taxi Driver', category: 'GENERAL', description: 'Pick up fares across the city and drop them at their destination.', basePay: 120, maxSlots: 12, missionType: 'TAXI' },
  { key: 'BUS_DRIVER', name: 'Bus Driver', category: 'GENERAL', description: 'Run the downtown loop and keep the city moving.', basePay: 110, maxSlots: 6, missionType: 'TAXI' },
  { key: 'DELIVERY_DRIVER', name: 'Delivery Driver', category: 'GENERAL', description: 'Move parcels between businesses before the timer runs out.', basePay: 95, maxSlots: 15, missionType: 'DELIVERY' },
  { key: 'TRUCK_DRIVER', name: 'Truck Driver', category: 'GENERAL', description: 'Haul freight from the harbour to the industrial estate.', basePay: 160, maxSlots: 8, missionType: 'TRUCK' },
  { key: 'COURIER', name: 'Courier', category: 'GENERAL', description: 'Fast same-day document deliveries on two wheels or four.', basePay: 85, maxSlots: 15, missionType: 'COURIER' },
  { key: 'MECHANIC', name: 'Mechanic', category: 'GENERAL', description: 'Respond to breakdowns and repair vehicles in the field.', basePay: 140, maxSlots: 6, missionType: 'MECHANIC' },
  { key: 'CONSTRUCTION', name: 'Construction Worker', category: 'GENERAL', description: 'Move materials between the depot and active sites.', basePay: 110, maxSlots: 10, missionType: 'CONSTRUCTION' },
  { key: 'SHOP_CLERK', name: 'Shop Clerk', category: 'GENERAL', description: 'Restock shelves and run deliveries for local stores.', basePay: 80, maxSlots: 20, missionType: 'SHOP' },
  { key: 'POLICE_OFFICER', name: 'Police Officer', category: 'PUBLIC', description: 'Patrol the districts and respond to dispatch calls.', basePay: 180, maxSlots: 8, missionType: 'POLICE' },
  { key: 'FIRE_FIGHTER', name: 'Fire Fighter', category: 'PUBLIC', description: 'Answer fire calls across the city.', basePay: 170, maxSlots: 6, missionType: 'FIRE' },
  { key: 'PARAMEDIC', name: 'Paramedic', category: 'PUBLIC', description: 'Reach patients quickly and get them to hospital.', basePay: 165, maxSlots: 6, missionType: 'PARAMEDIC' },
];

const ITEMS = [
  { key: 'burger', name: 'Burger', category: 'FOOD', price: 45, description: 'Restores a little health.' },
  { key: 'coffee', name: 'Coffee', category: 'FOOD', price: 25, description: 'A quick caffeine hit.' },
  { key: 'snacks', name: 'Snack Pack', category: 'FOOD', price: 30, description: 'Enough to keep going.' },
  { key: 'medkit', name: 'Medkit', category: 'MEDICAL', price: 500, description: 'Field medical kit.' },
  { key: 'repair_kit', name: 'Repair Kit', category: 'TOOLS', price: 350, description: 'Restores vehicle condition at the roadside.' },
  { key: 'fuel_can', name: 'Fuel Can', category: 'TOOLS', price: 120, description: 'Ten litres of petrol.' },
  { key: 'toolbox', name: 'Toolbox', category: 'TOOLS', price: 280, description: 'Required for mechanic work.' },
  { key: 'phone', name: 'Smartphone', category: 'ELECTRONICS', price: 900, description: 'Your city phone with all apps unlocked.' },
  { key: 'laptop', name: 'Laptop', category: 'ELECTRONICS', price: 1200, description: 'For remote work and admin tasks.' },
  { key: 'flowers', name: 'Bouquet', category: 'GIFT', price: 60, description: 'A nice gesture.' },
  { key: 'lottery_ticket', name: 'Lottery Ticket', category: 'MISC', price: 100, description: 'Maybe today is your day.' },
  { key: 'fishing_rod', name: 'Fishing Rod', category: 'LEISURE', price: 400, description: 'Fish at the harbour.' },
  { key: 'gas_mask', name: 'Gas Mask', category: 'PROTECTION', price: 900, description: 'Cosmetic protection for industrial zones.' },
  { key: 'car_wax', name: 'Car Wax', category: 'TOOLS', price: 90, description: 'Keeps your paint shiny.' },
];

const TYPE_MAP: Record<string, PropertyType> = {
  STUDIO: PropertyType.STUDIO,
  APARTMENT: PropertyType.APARTMENT,
  LUXURY_APARTMENT: PropertyType.LUXURY_APARTMENT,
  HOUSE: PropertyType.HOUSE,
  PENTHOUSE: PropertyType.PENTHOUSE,
};

async function main() {
  console.log('[seed] writing settings');
  await prisma.gameSettings.upsert({
    where: { id: 1 },
    create: { id: 1 },
    update: {},
  });

  console.log('[seed] vehicle catalogue');
  for (const model of VEHICLE_MODELS) {
    await prisma.vehicleModel.upsert({ where: { key: model.key }, create: model, update: { name: model.name, category: model.category, price: model.price, topSpeed: model.topSpeed, acceleration: model.acceleration, handling: model.handling, seats: model.seats, description: model.description } });
  }

  console.log('[seed] jobs');
  for (const job of JOBS) {
    await prisma.job.upsert({ where: { key: job.key }, create: job, update: { name: job.name, description: job.description, basePay: job.basePay, maxSlots: job.maxSlots, missionType: job.missionType, category: job.category } });
  }

  console.log('[seed] items');
  for (const item of ITEMS) {
    await prisma.item.upsert({ where: { key: item.key }, create: { ...item, stackable: true }, update: { name: item.name, price: item.price, description: item.description, category: item.category } });
  }

  console.log('[seed] properties from city layout');
  const city = getCityLayout();
  for (const listing of city.propertyListings) {
    await prisma.property.upsert({
      where: { key: listing.key },
      create: {
        key: listing.key,
        name: listing.name,
        type: TYPE_MAP[listing.type] ?? PropertyType.APARTMENT,
        district: listing.district,
        description: listing.description,
        price: listing.price,
        rentPrice: listing.rentPrice,
        interiorKey: listing.interiorKey,
        positionX: listing.x,
        positionZ: listing.z,
        rotationY: listing.rotationY,
        forSale: true,
        forRent: listing.type === 'STUDIO' || listing.type === 'APARTMENT',
        storageSlots: listing.type === 'HOUSE' || listing.type === 'PENTHOUSE' ? 40 : 20,
      },
      update: {
        name: listing.name,
        price: listing.price,
        rentPrice: listing.rentPrice,
        positionX: listing.x,
        positionZ: listing.z,
        description: listing.description,
      },
    });
  }

  console.log('[seed] game servers');
  const servers = [
    { name: 'Downtown 01', region: 'EU', description: 'The flagship 24/7 roleplay server. Busy streets, active economy.', maxPlayers: 30, motd: 'Welcome to CITY LIFE RP ONLINE. Press E near a door to enter, F to drive.' },
    { name: 'Harbour Nights', region: 'EU', description: 'Late-night harbour roleplay with heavy logistics traffic.', maxPlayers: 30, motd: 'Harbour district is open. Watch out for containers.' },
    { name: 'Airport Run', region: 'NA', description: 'Airport and suburban roleplay, lower population.', maxPlayers: 30, motd: 'Airport traffic is live. Cabs welcome.' },
  ];
  for (const server of servers) {
    await prisma.gameServer.upsert({ where: { name: server.name }, create: server, update: { description: server.description, maxPlayers: server.maxPlayers, motd: server.motd } });
  }

  console.log('[seed] announcements');
  const existingAnnouncement = await prisma.announcement.findFirst({ where: { title: 'Welcome to CITY LIFE RP ONLINE' } });
  if (!existingAnnouncement) {
    const admin = await prisma.user.findFirst({ where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] } } });
    if (admin) {
      await prisma.announcement.create({
        data: {
          title: 'Welcome to CITY LIFE RP ONLINE',
          body: 'Welcome to the city. Get a job at City Hall, buy a car at Midnight Motors, and find a home with Skyline Realty. Report rule breakers with the in-game phone.',
          level: 'INFO',
          createdByUserId: admin.id,
        },
      });
    } else {
      console.log('[seed] no administrator yet - create one with `npm run admin:create` and re-run the seed to publish the welcome notice.');
    }
  }

  const counts = {
    users: await prisma.user.count(),
    vehicles: await prisma.vehicleModel.count(),
    jobs: await prisma.job.count(),
    items: await prisma.item.count(),
    properties: await prisma.property.count(),
    servers: await prisma.gameServer.count(),
  };
  console.log('[seed] done', counts);
}

main()
  .catch((err) => {
    console.error('[seed] failed', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
