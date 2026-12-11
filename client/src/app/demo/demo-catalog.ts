// Illustrative v1.5 catalog snapshot. See docs/v1.6-demo-financial-integration.md.

export const DEMO_ALTERNATIVES_V1 = [
  {name: "Gym membership", category: "Fitness", currency: "EUR", description: "Invest in your fitness and wellbeing.", imageUrl: null, isActive: true, id: 1, priceCents: 3500},
  {name: "Books and learning", category: "Education", currency: "EUR", description: "Build new skills and knowledge.", imageUrl: null, isActive: true, id: 2, priceCents: 2000},
  {name: "Dinner with friends", category: "Dining", currency: "EUR", description: "Create memories with people you care about.", imageUrl: null, isActive: true, id: 3, priceCents: 5000},
  {name: "Quality headphones", category: "Technology", currency: "EUR", description: "Upgrade your everyday listening experience.", imageUrl: null, isActive: true, id: 4, priceCents: 12000},
  {name: "Weekend getaway", category: "Travel", currency: "EUR", description: "Spend time exploring somewhere new.", imageUrl: null, isActive: true, id: 5, priceCents: 25000},
  {name: "Technology fund", category: "Technology", currency: "EUR", description: "Put money aside for your next computer.", imageUrl: null, isActive: true, id: 6, priceCents: 80000},
  {name: "Swimming session", category: "Fitness", currency: "EUR", description: "Set aside time for low-impact exercise at a pool.", imageUrl: null, isActive: true, id: 7, priceCents: 1000},
  {name: "Running shoes", category: "Fitness", currency: "EUR", description: "Plan for footwear that supports a regular running routine.", imageUrl: null, isActive: true, id: 8, priceCents: 8000},
  {name: "Bicycle", category: "Fitness", currency: "EUR", description: "Compare the cost of a bicycle for exercise and short trips.", imageUrl: null, isActive: true, id: 9, priceCents: 35000},
  {name: "Online course", category: "Education", currency: "EUR", description: "Explore a structured lesson in a skill you want to learn.", imageUrl: null, isActive: true, id: 10, priceCents: 2500},
  {name: "Professional certification", category: "Education", currency: "EUR", description: "Plan for the cost of an example professional assessment.", imageUrl: null, isActive: true, id: 11, priceCents: 20000},
  {name: "Language course", category: "Education", currency: "EUR", description: "Set a budget for guided language study and conversation practice.", imageUrl: null, isActive: true, id: 12, priceCents: 30000},
  {name: "Coffee with a friend", category: "Dining", currency: "EUR", description: "Make time to catch up over a coffee.", imageUrl: null, isActive: true, id: 13, priceCents: 500},
  {name: "Groceries for a week", category: "Everyday Life", currency: "EUR", description: "Compare the cost of an example week of groceries.", imageUrl: null, isActive: true, id: 14, priceCents: 6000},
  {name: "Family dinner", category: "Dining", currency: "EUR", description: "Set a budget for sharing a meal with family.", imageUrl: null, isActive: true, id: 15, priceCents: 10000},
  {name: "Wireless earbuds", category: "Technology", currency: "EUR", description: "Compare a portable listening option for everyday use.", imageUrl: null, isActive: true, id: 16, priceCents: 5000},
  {name: "Smartwatch", category: "Technology", currency: "EUR", description: "Explore what a wearable for routines and activity tracking might cost.", imageUrl: null, isActive: true, id: 17, priceCents: 20000},
  {name: "Laptop", category: "Technology", currency: "EUR", description: "Estimate a computer budget for work, study or everyday tasks.", imageUrl: null, isActive: true, id: 18, priceCents: 100000},
  {name: "Cinema ticket", category: "Entertainment", currency: "EUR", description: "Compare the cost of seeing a film at a cinema.", imageUrl: null, isActive: true, id: 19, priceCents: 1000},
  {name: "Concert ticket", category: "Entertainment", currency: "EUR", description: "Set a budget for attending a live music event.", imageUrl: null, isActive: true, id: 20, priceCents: 6000},
  {name: "Summer vacation", category: "Travel", currency: "EUR", description: "Plan an illustrative budget for a summer trip.", imageUrl: null, isActive: true, id: 21, priceCents: 100000},
  {name: "Full tank of fuel", category: "Transport", currency: "EUR", description: "Compare the cost of refuelling a car for everyday travel.", imageUrl: null, isActive: true, id: 22, priceCents: 7000},
  {name: "Car maintenance", category: "Transport", currency: "EUR", description: "Set aside a budget for routine vehicle upkeep.", imageUrl: null, isActive: true, id: 23, priceCents: 15000},
  {name: "Car purchase fund", category: "Transport", currency: "EUR", description: "Consider a hypothetical savings goal for a future vehicle.", imageUrl: null, isActive: true, id: 24, priceCents: 500000},
] as const;

export const DEMO_INVESTMENTS_V1 = [
  {name: "Emergency Savings", description: "Illustrative emergency savings scenario. For demonstration purposes only.", minimumCents: 1000, incrementCents: null, rateHundredths: 0, id: 1, risk: "Inflation can reduce purchasing power."},
  {name: "Savings Account", description: "Illustrative savings account scenario. The assumed return is not guaranteed.", minimumCents: 5000, incrementCents: null, rateHundredths: 150, id: 2, risk: "Rates and account terms can change."},
  {name: "Government Bonds", description: "Illustrative government bonds scenario. The assumed return is not guaranteed.", minimumCents: 10000, incrementCents: 10000, rateHundredths: 250, id: 3, risk: "Bond values can fluctuate with maturity, yields and interest rates."},
  {name: "Global ETF", description: "Illustrative diversified ETF scenario. The assumed return is not guaranteed.", minimumCents: 2500, incrementCents: 2500, rateHundredths: 600, id: 4, risk: "Equity and currency risk, with possible overlap with other equity scenarios."},
  {name: "S&P 500", description: "Broad US large-company equity illustration. Equity, concentration and currency risks apply.", minimumCents: 2500, incrementCents: null, rateHundredths: 800, id: 5, risk: null},
  {name: "Gold", description: "Hypothetical gold price appreciation. Gold pays no interest or dividends, and its price can fall.", minimumCents: 2500, incrementCents: null, rateHundredths: 400, id: 6, risk: null},
  {name: "NASDAQ-100", description: "Large Nasdaq-listed non-financial companies. Concentrated equity exposure can amplify losses.", minimumCents: 2500, incrementCents: null, rateHundredths: 1000, id: 7, risk: null},
  {name: "Real Estate ETF (REIT)", description: "Listed real estate equities. Property markets, equity markets and interest rates affect results.", minimumCents: 2500, incrementCents: null, rateHundredths: 600, id: 8, risk: null},
] as const;
