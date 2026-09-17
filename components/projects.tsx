import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Gamepad2, Smartphone } from "lucide-react"

export default function Projects() {
  const projects = [
    {
      title: "Endless Runner (Unity)",
      description:
        "A fast-paced 3D endless runner built in Unity with C#, featuring procedural level generation, object pooling for performance, and increasing difficulty scaling.",
      tags: ["Unity", "C#", "3D", "Mobile"],
      type: "game",
    },
    {
      title: "2D Platformer (Unity)",
      description:
        "A pixel-art 2D platformer with custom physics, a state-machine character controller, enemy AI, and collectible progression systems.",
      tags: ["Unity", "C#", "2D", "Physics"],
      type: "game",
    },
    {
      title: "Puzzle Game (Unity)",
      description:
        "A grid-based puzzle game with level editor tooling, save/load progression, and integrated rewarded ads and in-app purchases.",
      tags: ["Unity", "C#", "IAP", "Unity Ads"],
      type: "game",
    },
    {
      title: "Commerce App",
      description:
        "A cross-platform shopping app with Firebase Authentication, secure payment integration, and real-time data synchronisation.",
      tags: ["React Native", "Firebase", "REST APIs", "Payments"],
      type: "app",
    },
    {
      title: "AI Automation Dashboard",
      description:
        "A web dashboard that automates repetitive business tasks through AI workflows, built with a UX-first design approach.",
      tags: ["AI Workflows", "UI/UX", "Web Dashboard"],
      type: "app",
    },
    {
      title: "Unity Games: Endless Runner & Grid Puzzle",
      description:
        "A 3D endless runner with procedural level generation and object pooling, plus a grid-based puzzle game with level-editor tooling and save/load.",
      tags: ["Unity", "C#", "3D", "Level Design"],
      type: "app",
    },
  ]

  return (
    <section id="projects" className="py-20">
      <div className="container px-4 md:px-6 mx-auto">
        <div className="space-y-12">
          <div className="space-y-4 text-center">
            <h2 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">Projects</h2>
            <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl/relaxed lg:text-base/relaxed xl:text-xl/relaxed">
              A selection of my mobile apps and Unity games
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-12">
            {projects.map((project, index) => (
              <div key={index} className="project-card">
                <Card className="overflow-hidden h-full flex flex-col">
                  <CardContent className="project-content flex-1 flex flex-col p-5">
                    <div className="flex items-center gap-2">
                      {project.type === "game" ? (
                        <Gamepad2 className="h-5 w-5 text-primary" />
                      ) : (
                        <Smartphone className="h-5 w-5 text-primary" />
                      )}
                      <h3 className="text-lg font-bold">{project.title}</h3>
                    </div>
                    <p className="text-sm text-muted-foreground mt-2 flex-1">{project.description}</p>
                    <div className="flex flex-wrap gap-2 mt-4">
                      {project.tags.map((tag, i) => (
                        <Badge key={i} variant="secondary" className="text-xs">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
