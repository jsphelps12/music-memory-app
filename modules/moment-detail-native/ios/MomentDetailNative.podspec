Pod::Spec.new do |s|
  s.name           = 'MomentDetailNative'
  s.version        = '0.1.0'
  s.summary        = 'Trial: the moment page in SwiftUI'
  s.description    = 'Expo SwiftUI view: the moment detail page drawn natively, data and actions from JS'
  s.license        = 'MIT'
  s.author         = 'Joshua Phelps'
  s.homepage       = 'https://github.com/joshuaphelps'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.dependency 'SDWebImage'

  s.source_files = "**/*.{h,m,swift}"
  s.frameworks = 'SwiftUI', 'MapKit', 'UIKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
