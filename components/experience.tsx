import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import Skills from "./skills-content"

export default function Experience() {
  const experiences = [
    {
      title: "Mobile App Developer",
      company: "Nexl Tech",
      period: "Feb 2025 - Jul 2025",
      location: "Gujranwala, Pakistan",
      achievements: [
        "Built and shipped cross-platform mobile features for Android and iOS using component-driven UI architecture",
        "Implemented Firebase Authentication flows including sign-up, login, session persistence, and protected navigation",
        "Integrated REST APIs and refined data synchronisation between the app and backend services",
        "Led debugging and release-stability work across mobile builds",
        "Integrated secure payment gateways for reliable in-app transactions",
      ],
    },
    {
      title: "Unity Game Developer",
      company: "Independent / Freelance",
      period: "2025 (8 months)",
      location: "Gujranwala, Pakistan",
      achievements: [
        "Designed and shipped 2D and 3D games in Unity using C# for gameplay and systems logic",
        "Implemented physics-driven mechanics, character controllers, and state machines",
        "Built reusable gameplay systems including inventory, scoring, and level progression",
        "Optimised game performance for mobile with object pooling and draw-call batching",
        "Integrated Unity Ads and in-app purchases, and published builds to app stores",
      ],
    },
    {
      title: "Software Developer (Remote)",
      company: "Nova Soft",
      period: "Mar 2024 - Aug 2024",
      location: "Lahore, Pakistan",
      achievements: [
        "Conducted R&D to evaluate emerging technologies and build scalable foundational architecture",
        "Developed core modules for enterprise ERP systems to streamline business workflows",
        "Implemented base application logic and core features, ensuring clean and maintainable code",
        "Optimized software performance and user interface elements to improve overall system reliability",
        "Collaborated effectively in a fully remote environment using Agile tools and asynchronous communication",
      ],
    },
  ]

  return (
    <section id="experience" className="py-20">
      <div className="container px-4 md:px-6 mx-auto">
        <div className="space-y-12">
          <div className="space-y-4 text-center">
            <h2 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">Experience</h2>
            <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl/relaxed lg:text-base/relaxed xl:text-xl/relaxed">
              My professional journey and key accomplishments
            </p>
          </div>

          <div className="space-y-8 mt-12">
            {experiences.map((experience, index) => (
              <div key={index} className="timeline-item">
                <Card className="border-l-4 border-l-primary transition-all duration-300 hover:shadow-lg">
                  <CardContent className="p-6">
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-4">
                      <div>
                        <h3 className="text-xl font-bold">{experience.title}</h3>
                        <p className="text-muted-foreground">{experience.company}</p>
                      </div>
                      <div className="mt-2 md:mt-0 flex flex-col md:items-end">
                        <Badge variant="outline" className="mb-1 md:mb-0">
                          {experience.period}
                        </Badge>
                        <span className="text-sm text-muted-foreground">{experience.location}</span>
                      </div>
                    </div>
                    <ul className="mt-4 space-y-2">
                      {experience.achievements.map((achievement, i) => (
                        <li key={i} className="flex items-start">
                          <span className="mr-2 mt-1 h-1.5 w-1.5 rounded-full bg-primary flex-shrink-0"></span>
                          <span className="text-sm text-muted-foreground">{achievement}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </div>
            ))}
          </div>

          {/* Skills Section */}
          <div className="mt-20" id="skills">
            <Skills />
          </div>
        </div>
      </div>
    </section>
  )
}
