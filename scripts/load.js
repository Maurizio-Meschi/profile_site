const components = [
    { id: 'nav',               file: './html/nav.html' },
    { id: 'section-hero',      file: './html/hero.html' },
    { id: 'section-projects',  file: './html/project.html' },
    { id: 'section-stack',     file: './html/stack.html' },
    { id: 'section-education', file: './html/education.html' },
    { id: 'section-contact',   file: './html/contact.html' }
];

async function loadComponents() {
    for (const component of components) {
        try {
            const response = await fetch(component.file);
            if (!response.ok) throw new Error(`Could not fetch ${component.file}`);
            
            const data = await response.text();
            const element = document.getElementById(component.id);
            if (element) {
                element.innerHTML = data;
            }
        } catch (error) {
            console.error('Error loading component:', error);
        }
    }
    
    // NEW: Dispatch event when ALL components are injected
    document.dispatchEvent(new Event('componentsLoaded'));
}

// Initialize the loading
loadComponents();