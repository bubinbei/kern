"""U3: trusted built-in UI lifecycle on an owned synthetic pipeline, no COM."""
from validate_ui_health import main

if __name__ == '__main__':
    main(browser_script='tools/validate_ui_registry_browser.cjs', stage='U3', start_backup=True)
