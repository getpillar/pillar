import type { ToolBoxTalkTemplate } from "../types/tool-box-talk.types.js";

/**
 * Pre-loaded 5-minute safety talk templates covering the most common
 * construction hazard topics. Superintendents can schedule these directly
 * or use them as a starting point for custom talks.
 */
export const TOOL_BOX_TALK_TEMPLATES: ToolBoxTalkTemplate[] = [
  {
    topic: "fall_protection",
    title: "Fall Protection: Your Life Depends On It",
    durationMins: 5,
    content: `## Key Points
- Falls are the **#1 cause of death** in construction (OSHA Fatal Four).
- **100% tie-off** is required at heights of 6 feet or more on construction sites.
- Inspect your harness, lanyard, and anchor points **before every use**.
- Never use damaged fall protection equipment — tag it out and report it.

## Discussion Topics
1. What fall hazards exist on our current site?
2. Has anyone noticed damaged fall protection equipment this week?
3. Are all leading edges properly guarded or roped off?

## Remember
A fall from just 6 feet can result in a fatality. Take the extra 30 seconds to clip in.`,
  },
  {
    topic: "scaffolding",
    title: "Scaffolding Safety: Build It Right, Use It Right",
    durationMins: 5,
    content: `## Key Points
- Only **competent persons** may erect, alter, or dismantle scaffolds.
- Inspect scaffolding at the start of each shift and after any weather event.
- Guardrails, midrails, and toeboards are required on all open sides at 10+ feet.
- Never exceed the scaffold's rated load capacity.

## Discussion Topics
1. Is all scaffolding on site currently tagged and inspected?
2. Are access ladders and stair towers in place?
3. Has the base been properly leveled and mudsills installed?

## Remember
If you see an unsafe scaffold — do NOT use it. Report it immediately.`,
  },
  {
    topic: "trenching",
    title: "Trenching & Excavation: The Silent Killer",
    durationMins: 5,
    content: `## Key Points
- One cubic yard of soil weighs as much as a **car (3,000+ lbs)**.
- All trenches 5 feet deep or more require a protective system (sloping, shoring, or shielding).
- A **competent person** must inspect the trench daily and after rain events.
- Never enter a trench without a safe means of egress within 25 feet.

## Discussion Topics
1. What type of soil are we working in? (Type A, B, or C)
2. Where are the underground utilities located?
3. Is the spoil pile at least 2 feet from the edge?

## Remember
A trench can collapse in seconds. There is no time to react.`,
  },
  {
    topic: "electrical_safety",
    title: "Electrical Safety: Respect the Power",
    durationMins: 5,
    content: `## Key Points
- Assume all wires are **live** until confirmed otherwise by a qualified electrician.
- Maintain at least **10 feet** of clearance from overhead power lines.
- Use GFCI protection on all temporary power outlets.
- Never use damaged cords, plugs, or receptacles.

## Discussion Topics
1. Are all temporary cords on site in good condition?
2. Where are the panel boxes and are they properly labeled?
3. Is lockout/tagout being followed during electrical work?

## Remember
Electricity can kill instantly. Always de-energize, test, and ground before working on circuits.`,
  },
  {
    topic: "ppe",
    title: "PPE: Your Last Line of Defense",
    durationMins: 5,
    content: `## Key Points
- PPE is the **last line of defense** — it does not eliminate the hazard.
- Hard hats, safety glasses, and hi-viz vests are required **at all times** on site.
- Hearing protection is required in areas exceeding 85 dB.
- Inspect your PPE before each use and replace damaged equipment.

## Discussion Topics
1. Is everyone wearing the correct PPE for their current task?
2. Does anyone need replacement PPE?
3. Are task-specific PPE requirements posted at work areas?

## Remember
PPE only works if you wear it correctly, every time.`,
  },
  {
    topic: "heat_illness",
    title: "Heat Illness Prevention: Water, Rest, Shade",
    durationMins: 5,
    content: `## Key Points
- Heat-related illness can progress from cramps to heat stroke in minutes.
- Drink water every **15 minutes**, even if you are not thirsty.
- Take breaks in the shade — use the buddy system to watch for symptoms.
- Know the signs: dizziness, nausea, confusion, hot/dry skin = **call 911**.

## Discussion Topics
1. Where are the water coolers and shade structures on site today?
2. Has anyone experienced heat-related symptoms this season?
3. Are new workers being gradually acclimatized?

## Remember
Heat kills more workers than any other weather hazard. Stay hydrated.`,
  },
  {
    topic: "ladder_safety",
    title: "Ladder Safety: Three Points of Contact",
    durationMins: 5,
    content: `## Key Points
- Maintain **three points of contact** at all times (two hands + one foot or two feet + one hand).
- Set the ladder at a **4:1 ratio** — for every 4 feet of height, the base should be 1 foot from the wall.
- Extend the ladder **3 feet** above the landing surface.
- Never use the top two rungs of a stepladder.

## Discussion Topics
1. Are all ladders on site in good condition and inspected?
2. Is anyone using a ladder when a scaffold or lift would be safer?
3. Are ladders being secured to prevent sliding?

## Remember
A ladder is a tool, not a work platform. If the job takes more than a few minutes, consider an alternative.`,
  },
  {
    topic: "fire_prevention",
    title: "Fire Prevention: Every Second Counts",
    durationMins: 5,
    content: `## Key Points
- Know the location of **all fire extinguishers** on site and verify they are inspected monthly.
- Hot work (welding, cutting, grinding) requires a **hot work permit** and fire watch.
- Keep combustible materials away from ignition sources — maintain a 35-foot clear zone.
- Know the evacuation routes and muster points.

## Discussion Topics
1. Where are the fire extinguishers closest to your work area?
2. Is anyone performing hot work today? Is the permit in place?
3. Are flammable liquids stored properly in approved containers?

## Remember
Fire can double in size every 60 seconds. React immediately and evacuate if needed.`,
  },
  {
    topic: "housekeeping",
    title: "Housekeeping: A Clean Site is a Safe Site",
    durationMins: 5,
    content: `## Key Points
- Slip, trip, and fall hazards are the most common injuries on construction sites.
- Clean up debris, cords, and materials from walkways and work areas **continuously**.
- Stack materials neatly and secure them against tipping.
- Ensure proper lighting in all work areas, especially stairwells and corridors.

## Discussion Topics
1. Are walkways and stairways clear of obstructions?
2. Is material being stored properly and not blocking exits?
3. Are trash and debris being removed regularly?

## Remember
Take 5 minutes at the end of each shift to clean your area. You are protecting the next crew.`,
  },
  {
    topic: "hazard_communication",
    title: "Hazard Communication: Know What You Are Working With",
    durationMins: 5,
    content: `## Key Points
- All hazardous chemicals on site must have a **Safety Data Sheet (SDS)** available.
- Read container labels before use — they contain hazard warnings and first aid info.
- Never transfer chemicals to unlabeled containers.
- Know the location of the SDS binder and eye wash stations.

## Discussion Topics
1. What chemicals are being used on site today?
2. Does everyone know where to find the SDS binder?
3. Are all containers properly labeled?

## Remember
If you do not know what a substance is, do not touch it. Ask your supervisor.`,
  },
  {
    topic: "lockout_tagout",
    title: "Lockout/Tagout: Control the Energy",
    durationMins: 5,
    content: `## Key Points
- **Lockout/Tagout (LOTO)** prevents the unexpected startup of machinery during maintenance.
- Only **authorized employees** may apply and remove lockout devices.
- Each worker must apply their **own lock** — never rely on someone else's lock.
- Verify zero energy state before beginning work.

## Discussion Topics
1. What equipment on site requires LOTO procedures?
2. Does everyone have their own lock and tag?
3. Has anyone witnessed an improper LOTO procedure?

## Remember
Stored energy (electrical, hydraulic, pneumatic, gravity) can release without warning. Always lock out.`,
  },
  {
    topic: "confined_space",
    title: "Confined Space Entry: Plan Before You Enter",
    durationMins: 5,
    content: `## Key Points
- A confined space has limited entry/exit, is not designed for continuous occupancy, and may have atmospheric hazards.
- **Permit-required** confined spaces need air monitoring, rescue plans, and an attendant.
- Never enter a confined space to rescue someone — call trained rescue personnel.
- Test the atmosphere **before entry** and continuously monitor.

## Discussion Topics
1. Are there any confined spaces on our current site?
2. Is our rescue plan current and has the team been briefed?
3. Are atmospheric monitors calibrated and charged?

## Remember
The #1 cause of multiple fatalities in confined spaces is would-be rescuers entering without protection.`,
  },
  {
    topic: "crane_safety",
    title: "Crane Safety: Look Up, Stay Alert",
    durationMins: 5,
    content: `## Key Points
- Never stand under a suspended load — maintain a safe distance at all times.
- Only **certified operators** may operate cranes; only **qualified riggers** may rig loads.
- Perform daily crane inspections and document findings.
- Maintain power line clearance (minimum 20 feet for lines up to 350 kV).

## Discussion Topics
1. What are today's crane operations and critical picks?
2. Has the operator performed the pre-operation inspection?
3. Are tag lines being used to control loads?

## Remember
A crane's capacity changes with boom angle and radius. Never exceed the load chart.`,
  },
  {
    topic: "back_injury_prevention",
    title: "Back Injury Prevention: Lift Smart",
    durationMins: 5,
    content: `## Key Points
- Back injuries are the **most common** workplace injury in construction.
- Lift with your legs, not your back — keep the load close to your body.
- If it is over **50 lbs**, get help or use mechanical assistance.
- Stretch before your shift and take micro-breaks to reduce fatigue.

## Discussion Topics
1. What heavy lifting tasks are planned today?
2. Are hoists, carts, or dollies available for heavy items?
3. Has anyone been experiencing back pain or discomfort?

## Remember
One bad lift can cause a lifetime of pain. Take the extra time to lift properly.`,
  },
  {
    topic: "struck_by_hazards",
    title: "Struck-By Hazards: Stay Out of the Line of Fire",
    durationMins: 5,
    content: `## Key Points
- **Struck-by** incidents are the #2 cause of construction fatalities (OSHA Fatal Four).
- Types: struck by falling objects, flying objects, swinging objects, or rolling objects.
- Secure tools and materials at height — use tool lanyards and toe boards.
- Wear a hard hat at all times and maintain awareness of overhead work.

## Discussion Topics
1. Is any overhead work happening today? Are barricades in place below?
2. Are tools being secured against falling?
3. Is heavy equipment operating near foot traffic?

## Remember
Never walk under active overhead work. Use designated walkways.`,
  },
  {
    topic: "silica_exposure",
    title: "Silica Exposure: Protect Your Lungs",
    durationMins: 5,
    content: `## Key Points
- Crystalline silica dust is generated by cutting, grinding, or drilling concrete, stone, and masonry.
- Silica exposure can cause **silicosis**, lung cancer, and kidney disease.
- Use wet methods, vacuum dust collection, and NIOSH-approved respirators.
- OSHA PEL is 50 µg/m³ — exposure can exceed this in seconds without controls.

## Discussion Topics
1. Is anyone cutting, grinding, or drilling concrete/masonry today?
2. Are dust controls (water, vacuums) in place?
3. Has everyone been fit-tested for their respirator?

## Remember
Silica dust particles are invisible. Just because you cannot see it does not mean it is not there.`,
  },
];
