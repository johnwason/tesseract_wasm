/**
 * @file tesseract_wasm.cpp
 * @brief Minimal JavaScript API for running Tesseract task_composer pipelines in WebAssembly
 *
 * The module runs in a Web Worker (or node), so calls may block while the Taskflow executor plans.
 * Results are returned as JSON strings. Viewer updates use the three.js viewer's websocket message
 * format, so they can be posted straight to an unmodified tesseract_visualization_threejs client.
 */
#include <emscripten/bind.h>
#include <emscripten/val.h>

#include <chrono>
#include <filesystem>
#include <memory>
#include <atomic>
#include <mutex>
#include <thread>
#include <sstream>
#include <string>
#include <vector>

#include <json/json.h>
#include <yaml-cpp/yaml.h>

#include <tesseract/command_language/composite_instruction.h>
#include <tesseract/command_language/move_instruction.h>
#include <tesseract/command_language/cartesian_waypoint.h>
#include <tesseract/command_language/joint_waypoint.h>
#include <tesseract/command_language/state_waypoint.h>
#include <tesseract/command_language/utils.h>
#include <tesseract/common/profile_dictionary.h>
#include <tesseract/common/resource_locator.h>
#include <tesseract/environment/environment.h>
#include <tesseract/kinematics/joint_group.h>
#include <tesseract/task_composer/task_composer_context.h>
#include <tesseract/task_composer/task_composer_data_storage.h>
#include <tesseract/task_composer/task_composer_executor.h>
#include <tesseract/task_composer/task_composer_future.h>
#include <tesseract/task_composer/task_composer_node.h>
#include <tesseract/task_composer/task_composer_node_info.h>
#include <tesseract/task_composer/task_composer_plugin_factory.h>
#include <tesseract/visualization/threejs/viewer_state.h>

namespace
{
using namespace tesseract::command_language;
using namespace tesseract::task_composer;

std::string toJson(const Json::Value& value)
{
  Json::StreamWriterBuilder builder;
  builder["indentation"] = "";
  return Json::writeString(builder, value);
}

using tesseract::common::JointId;

std::vector<JointId> toJointIds(const std::vector<std::string>& names) { return { names.begin(), names.end() }; }

Eigen::VectorXd toVector(const std::vector<double>& v) { return Eigen::Map<const Eigen::VectorXd>(v.data(), static_cast<Eigen::Index>(v.size())); }

class Planner
{
public:
  /** @param config_url Task composer plugin config, as a package:// or file path */
  explicit Planner(const std::string& config_url)
  {
    auto resource = locator_->locateResource(config_url);
    if (resource == nullptr)
      throw std::runtime_error("Could not locate task composer config: " + config_url);
    factory_ = std::make_unique<TaskComposerPluginFactory>(std::filesystem::path(resource->getFilePath()), *resource);
    executor_ = factory_->createTaskComposerExecutor("TaskflowExecutor");
    if (executor_ == nullptr)
      throw std::runtime_error("Failed to create TaskflowExecutor");
    viewer_.setMessageCallback([this](std::shared_ptr<const std::string> msg) { messages_.push_back(*msg); });
  }

  ~Planner()
  {
    if (job_.joinable())
      job_.join();
  }
  Planner(const Planner&) = delete;
  Planner& operator=(const Planner&) = delete;

  /** @brief Load an environment from URDF and SRDF text. Meshes are resolved with package:// URLs */
  std::string loadEnvironment(const std::string& urdf, const std::string& srdf)
  {
    auto env = std::make_shared<tesseract::environment::Environment>();
    if (!env->init(urdf, srdf, locator_))
      throw std::runtime_error("Failed to initialize environment");
    env_ = env;
    viewer_.setEnvironment(*env_);

    Json::Value out;
    Json::Value groups(Json::arrayValue);
    for (const auto& g : env_->getGroupNames())
      groups.append(g);
    out["groups"] = groups;
    return toJson(out);
  }

  /** @brief Joint names and limits of a group, and the current joint positions */
  std::string groupInfo(const std::string& group) const
  {
    requireEnv();
    auto jg = env_->getJointGroup(group);
    Json::Value out;
    Json::Value names(Json::arrayValue), lower(Json::arrayValue), upper(Json::arrayValue), pos(Json::arrayValue);
    const auto limits = jg->getLimits();
    const auto& ids = jg->getJointIds();
    const auto current = env_->getCurrentJointValues(ids);
    for (std::size_t i = 0; i < ids.size(); ++i)
    {
      names.append(ids[i].name());
      lower.append(limits.joint_limits(static_cast<Eigen::Index>(i), 0));
      upper.append(limits.joint_limits(static_cast<Eigen::Index>(i), 1));
      pos.append(current(static_cast<Eigen::Index>(i)));
    }
    out["joint_names"] = names;
    out["lower"] = lower;
    out["upper"] = upper;
    out["position"] = pos;
    out["base_link"] = jg->getBaseLinkId().name();
    out["active_links"] = Json::Value(Json::arrayValue);
    for (const auto& l : jg->getActiveLinkIds())
      out["active_links"].append(l.name());
    return toJson(out);
  }

  /** @brief Plan a freespace motion between joint positions with the named pipeline */
  std::string planJoint(const std::string& pipeline,
                        const std::string& group,
                        const std::string& tcp_frame,
                        const std::vector<double>& start,
                        const std::vector<double>& goal)
  {
    requireEnv();
    auto jg = env_->getJointGroup(group);
    const std::vector<JointId>& names = jg->getJointIds();
    if (start.size() != names.size() || goal.size() != names.size())
      throw std::runtime_error("start and goal must have one value per joint in " + group);

    CompositeInstruction program("DEFAULT", tesseract::common::ManipulatorInfo(group, jg->getBaseLinkId().name(), tcp_frame));
    MoveInstruction start_instruction(StateWaypoint(names, toVector(start)), MoveInstructionType::FREESPACE);
    start_instruction.setDescription("Start Instruction");
    program.push_back(start_instruction);
    program.push_back(MoveInstruction(JointWaypoint(names, toVector(goal)), MoveInstructionType::FREESPACE));
    return run(pipeline, program);
  }

  /** @brief Plan a freespace motion from joint positions to a Cartesian pose (xyz, quaternion wxyz) of tcp_frame */
  std::string planCartesian(const std::string& pipeline,
                            const std::string& group,
                            const std::string& tcp_frame,
                            const std::vector<double>& start,
                            const std::vector<double>& xyz,
                            const std::vector<double>& wxyz)
  {
    requireEnv();
    if (xyz.size() != 3 || wxyz.size() != 4)
      throw std::runtime_error("xyz needs 3 values and wxyz needs 4");
    auto jg = env_->getJointGroup(group);
    const std::vector<JointId>& names = jg->getJointIds();
    if (start.size() != names.size())
      throw std::runtime_error("start must have one value per joint in " + group);

    Eigen::Isometry3d goal = Eigen::Isometry3d::Identity();
    goal.translation() = Eigen::Vector3d(xyz[0], xyz[1], xyz[2]);
    goal.linear() = Eigen::Quaterniond(wxyz[0], wxyz[1], wxyz[2], wxyz[3]).normalized().toRotationMatrix();

    CompositeInstruction program("DEFAULT", tesseract::common::ManipulatorInfo(group, jg->getBaseLinkId().name(), tcp_frame));
    MoveInstruction start_instruction(StateWaypoint(names, toVector(start)), MoveInstructionType::FREESPACE);
    start_instruction.setDescription("Start Instruction");
    program.push_back(start_instruction);
    program.push_back(MoveInstruction(CartesianWaypoint(goal), MoveInstructionType::FREESPACE));
    return run(pipeline, program);
  }

  /**
   * @brief Asynchronous versions of planJoint and planCartesian
   * @details The plan runs on its own thread, and the caller polls jobDone() from the event loop. Threads that
   * the planners start and join are only returned to Emscripten's pool when the module's main thread gets back
   * to its event loop, so blocking it for a whole plan can exhaust the pool (OMPL starts threads per attempt).
   */
  void startPlanJoint(const std::string& pipeline,
                      const std::string& group,
                      const std::string& tcp_frame,
                      const std::vector<double>& start,
                      const std::vector<double>& goal)
  {
    startJob([=, this] { return planJoint(pipeline, group, tcp_frame, start, goal); });
  }

  void startPlanCartesian(const std::string& pipeline,
                          const std::string& group,
                          const std::string& tcp_frame,
                          const std::vector<double>& start,
                          const std::vector<double>& xyz,
                          const std::vector<double>& wxyz)
  {
    startJob([=, this] { return planCartesian(pipeline, group, tcp_frame, start, xyz, wxyz); });
  }

  bool jobDone() const { return job_done_.load(); }

  /** @brief Join the finished job and return its JSON result */
  std::string takeJobResult()
  {
    if (!job_.joinable())
      throw std::runtime_error("No planning job was started");
    job_.join();
    return std::move(job_result_);
  }

  /** @brief Set joint positions in the environment and the viewer */
  void setJointPositions(const std::vector<std::string>& names, const std::vector<double>& values)
  {
    requireEnv();
    env_->setState(toJointIds(names), toVector(values));
    viewer_.setSceneState(env_->getState());
  }

  /** @brief The current scene as glTF JSON, as the viewer client fetches tesseract_scene.gltf */
  std::string sceneGltf() const
  {
    auto r = viewer_.sceneGltf();
    return r.body ? *r.body : std::string{};
  }

  /** @brief The last trajectory in the viewer's tesseract_trajectory.json format */
  std::string trajectoryJson() const
  {
    auto r = viewer_.trajectoryJson();
    return r.body ? *r.body : std::string{};
  }

  /** @brief Viewer messages queued since the last call, as a JSON array of message strings */
  std::string takeViewerMessages()
  {
    Json::Value out(Json::arrayValue);
    for (auto& m : messages_)
      out.append(m);
    messages_.clear();
    return toJson(out);
  }

  /** @brief Names of the configured task composer nodes (pipelines and tasks) */
  std::vector<std::string> pipelines() const
  {
    std::vector<std::string> out;
    const YAML::Node tasks = factory_->getConfig()["task_composer_plugins"]["tasks"]["plugins"];
    for (const auto& kv : tasks)
      out.push_back(kv.first.as<std::string>());
    return out;
  }

private:
  std::shared_ptr<tesseract::common::ResourceLocator> locator_ =
      std::make_shared<tesseract::common::GeneralResourceLocator>();
  std::unique_ptr<TaskComposerPluginFactory> factory_;
  std::shared_ptr<TaskComposerExecutor> executor_;
  std::shared_ptr<tesseract::environment::Environment> env_;
  tesseract::visualization::threejs::ViewerState viewer_;
  std::vector<std::string> messages_;

  std::thread job_;
  std::atomic<bool> job_done_{ true };
  std::string job_result_;

  template <typename F>
  void startJob(F&& fn)
  {
    if (job_.joinable())
    {
      if (!job_done_.load())
        throw std::runtime_error("A planning job is already running");
      job_.join();
    }
    job_done_ = false;
    job_ = std::thread([this, fn = std::forward<F>(fn)]() mutable {
      try
      {
        job_result_ = fn();
      }
      catch (const std::exception& e)
      {
        Json::Value out;
        out["success"] = false;
        out["error"] = e.what();
        job_result_ = toJson(out);
      }
      job_done_ = true;
    });
  }

  void requireEnv() const
  {
    if (env_ == nullptr)
      throw std::runtime_error("loadEnvironment must be called first");
  }

  std::string run(const std::string& pipeline, const CompositeInstruction& program)
  {
    try
    {
      return runImpl(pipeline, program);
    }
    catch (const std::exception& e)
    {
      Json::Value out;
      out["pipeline"] = pipeline;
      out["success"] = false;
      out["error"] = e.what();
      out["num_states"] = 0;
      out["planning_ms"] = 0.0;
      out["tasks"] = Json::Value(Json::arrayValue);
      return toJson(out);
    }
  }

  std::string runImpl(const std::string& pipeline, const CompositeInstruction& program)
  {
    TaskComposerNode::UPtr task = factory_->createTaskComposerNode(pipeline);
    if (task == nullptr)
      throw std::runtime_error("Unknown pipeline: " + pipeline);
    // Most pipelines take planning_input; the Descartes and OMPL ones still name the port program
    const auto& inputs = task->getInputPortMappings();
    const std::string input_key = inputs.contains("planning_input") ? inputs.single("planning_input") : inputs.single("program");
    const std::string output_key = task->getOutputPortMappings().single("program");

    auto data = std::make_unique<TaskComposerDataStorage>();
    data->setData(input_key, program);
    data->setData("environment", std::shared_ptr<const tesseract::environment::Environment>(env_));
    data->setData("profiles", std::make_shared<tesseract::common::ProfileDictionary>());

    const auto t0 = std::chrono::steady_clock::now();
    auto context = std::make_shared<TaskComposerContext>(task->getName(), std::move(data));
    TaskComposerFuture::UPtr future = executor_->run(*task, std::move(context));
    future->wait();
    const double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();

    Json::Value out;
    out["pipeline"] = pipeline;
    out["success"] = future->context->isSuccessful() && !future->context->isAborted();
    out["planning_ms"] = ms;

    Json::Value tasks(Json::arrayValue);
    for (const auto& [uuid, info] : future->context->task_infos->getInfoMap())
    {
      Json::Value t;
      t["name"] = info.name;
      t["status_code"] = info.status_code;
      t["message"] = info.status_message;
      tasks.append(t);
    }
    out["tasks"] = tasks;

    auto result = future->context->data_storage->getData(output_key);
    if (!result.isNull())
    {
      const auto& output_program = result.as<CompositeInstruction>();
      const tesseract::common::JointTrajectory traj = toJointTrajectory(output_program);
      viewer_.setTrajectory(traj);
      out["num_states"] = static_cast<Json::UInt>(traj.size());
      out["duration"] = traj.empty() ? 0.0 : traj.back().time;
    }
    else
    {
      out["num_states"] = 0;
    }
    return toJson(out);
  }
};

std::string exceptionMessage(std::intptr_t ptr) { return std::string(reinterpret_cast<std::exception*>(ptr)->what()); }

}  // namespace

EMSCRIPTEN_BINDINGS(tesseract_wasm)
{
  emscripten::register_vector<double>("VectorDouble");
  emscripten::register_vector<std::string>("VectorString");
  emscripten::function("exceptionMessage", &exceptionMessage);
  emscripten::class_<Planner>("Planner")
      .constructor<std::string>()
      .function("loadEnvironment", &Planner::loadEnvironment)
      .function("groupInfo", &Planner::groupInfo)
      .function("planJoint", &Planner::planJoint)
      .function("planCartesian", &Planner::planCartesian)
      .function("startPlanJoint", &Planner::startPlanJoint)
      .function("startPlanCartesian", &Planner::startPlanCartesian)
      .function("jobDone", &Planner::jobDone)
      .function("takeJobResult", &Planner::takeJobResult)
      .function("setJointPositions", &Planner::setJointPositions)
      .function("sceneGltf", &Planner::sceneGltf)
      .function("trajectoryJson", &Planner::trajectoryJson)
      .function("takeViewerMessages", &Planner::takeViewerMessages)
      .function("pipelines", &Planner::pipelines);
}
