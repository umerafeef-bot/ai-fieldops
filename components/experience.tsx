import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import Skills from "./skills-content"

export default function Experience() {
  const experiences = [
    {
      title: "AI Automation Intern",
      company: "CodeAlpha",
      period: "6 months",
      location: "",
      summary: "Worked on AI automation and n8n-based workflow projects, developing practical automation solutions and integrating AI into business workflows.",
      achievements: [],
    },
    {
      title: "Mobile App Developer",
      company: "Nexl Tech",
      period: "Feb 2025 - Jul 2025 | 6 months",
      location: "Gujranwala, Pakistan",
      achievements: [
        "Built and shipped cross-platform mobile features for Android and iOS using a component-driven UI structure.",
        "Implemented Firebase Authentication flows including sign-up, login, session persistence and auth-protected navigation.",
        "Integrated REST APIs and refined data synchronisation between the app and backend services.",
        "Led debugging and release-stability work; integrated secure payment gateways for reliable in-app transactions.",
      ],
    },
    {
      title: "Software Developer (Remote)",
      company: "Nova Soft",
      period: "Mar 2024 - Aug 2024 | 6 months",
      location: "Lahore, Pakistan",
      achievements: [
        "Developed core application modules and feature logic in a production codebase, writing clean and maintainable code.",
        "Worked fully remotely with an Agile team using asynchronous communication and code review.",
      ],
    },
    {
      title: "Unity Game Developer",
      company: "Independent / Freelance",
      period: "2025 | 8 months",
      location: "Gujranwala, Pakistan",
      summary: "Shipped 2D and 3D mobile games in Unity (C#), publishing optimised builds to app stores with ads and in-app purchases.",
      achievements: [],
    },
  ]

  return (
    <section id="experience" className="py-20">
      <div className="container mx-auto px-4 md:px-6">
        <div className="space-y-12">
          <div className="space-y-4 text-center">
            <h2 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">Experience</h2>
            <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl/relaxed lg:text-base/relaxed xl:text-xl/relaxed">AI automation, mobile development and software engineering experience.</p>
          </div>
          <div className="mt-12 space-y-8">
            {experiences.map((experience) => (
              <div key={`${experience.company}-${experience.title}`} className="timeline-item">
                <Card className="border-l-4 border-l-primary transition-all duration-300 hover:shadow-lg">
                  <CardContent className="p-6">
                    <div className="mb-4 flex flex-col md:flex-row md:items-center md:justify-between">
                      <div><h3 className="text-xl font-bold">{experience.title}</h3><p className="text-muted-foreground">{experience.company}</p></div>
                      <div className="mt-2 flex flex-col md:mt-0 md:items-end"><Badge variant="outline" className="mb-1 md:mb-0">{experience.period}</Badge>{experience.location && <span className="text-sm text-muted-foreground">{experience.location}</span>}</div>
                    </div>
                    {experience.summary && <p className="text-sm text-muted-foreground">{experience.summary}</p>}
                    {experience.achievements.length > 0 && <ul className="mt-4 space-y-2">{experience.achievements.map((achievement) => <li key={achievement} className="flex items-start"><span className="mr-2 mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" /><span className="text-sm text-muted-foreground">{achievement}</span></li>)}</ul>}
                  </CardContent>
                </Card>
              </div>
            ))}
          </div>
          <div className="mt-20" id="skills"><Skills /></div>
        </div>
      </div>
    </section>
  )
}
