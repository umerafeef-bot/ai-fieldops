import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ExternalLink, Gamepad2, Github, Smartphone, Sparkles, Watch } from "lucide-react"

export default function Projects() {
  const featuredProjects = [
    {
      title: "AI FieldOps",
      description:
        "AI-assisted field-service management application for triage, technician recommendations, job summaries and business Q&A, designed so AI advises while server-side validation controls actions.",
      tags: ["GenAI / LLM", "AI Automation", "Full Stack"],
      href: "https://github.com/umerafeef-bot/ai-fieldops",
      icon: Sparkles,
    },
    {
      title: "Umer-Watches",
      description:
        "Premium watch storefront featuring an interactive Three.js/3D watch hero, responsive product presentation, polished UI and modern e-commerce-oriented design.",
      tags: ["Web Development", "Three.js", "Interactive UI", "E-commerce"],
      href: "https://github.com/umerafeef-bot/Umer-Watches",
      icon: Watch,
    },
  ]

  const projects = [
    {
      title: "Commerce App",
      description: "Cross-platform shopping app with Firebase Authentication, secure payment integration and real-time data synchronisation.",
      tags: ["React Native", "Mobile", "Firebase"],
      icon: Smartphone,
    },
    {
      title: "Unity Games",
      description: "3D endless runner with procedural level generation and object pooling, plus a grid-based puzzle game with level-editor tooling and save/load.",
      tags: ["Unity", "C#"],
      icon: Gamepad2,
    },
  ]

  return (
    <section id="projects" className="py-20">
      <div className="container px-4 md:px-6 mx-auto">
        <div className="space-y-12">
          <div className="space-y-4 text-center">
            <h2 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">Projects</h2>
            <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl/relaxed lg:text-base/relaxed xl:text-xl/relaxed">
              Selected work across AI automation, full-stack applications, mobile development and interactive web experiences.
            </p>
          </div>

          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <Sparkles className="h-5 w-5 text-primary" />
              <h3 className="text-xl font-bold">Featured Projects</h3>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {featuredProjects.map((project) => {
                const Icon = project.icon
                return (
                  <Card key={project.title} className="group h-full overflow-hidden border-primary/30 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-primary/10">
                    <div className="h-2 bg-gradient-to-r from-primary via-primary/60 to-primary/20" />
                    <CardContent className="flex h-full flex-col p-6">
                      <div className="mb-5 flex items-start justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <div className="rounded-xl bg-primary/10 p-3 text-primary">
                            <Icon className="h-6 w-6" />
                          </div>
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Featured</p>
                            <h3 className="text-2xl font-bold">{project.title}</h3>
                          </div>
                        </div>
                      </div>
                      <p className="flex-1 text-muted-foreground">{project.description}</p>
                      <div className="mt-6 flex flex-wrap gap-2">
                        {project.tags.map((tag) => <Badge key={tag} variant="secondary">{tag}</Badge>)}
                      </div>
                      <div className="mt-6">
                        <Button asChild variant="outline">
                          <a href={project.href} target="_blank" rel="noopener noreferrer">
                            <Github className="mr-2 h-4 w-4" /> Repository <ExternalLink className="ml-2 h-4 w-4" />
                          </a>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {projects.map((project) => {
              const Icon = project.icon
              return (
                <Card key={project.title} className="project-card h-full transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
                  <CardContent className="flex h-full flex-col p-6">
                    <div className="flex items-center gap-3">
                      <Icon className="h-5 w-5 text-primary" />
                      <h3 className="text-xl font-bold">{project.title}</h3>
                    </div>
                    <p className="mt-3 flex-1 text-sm text-muted-foreground">{project.description}</p>
                    <div className="mt-5 flex flex-wrap gap-2">
                      {project.tags.map((tag) => <Badge key={tag} variant="secondary" className="text-xs">{tag}</Badge>)}
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
